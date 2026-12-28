import { test } from "node:test";
import assert from "node:assert/strict";
import { assertsAbsence, directFrom, directResearch } from "../src/research-direct";
import { resetPhraseState } from "../src/llm";

const found = { subject: "s", verdict: "evidence", confidence: 0.9, reason: "A study of cervical cancer screening in Delhi.", trials: [], citations: [{ title: "x", url: "u" }] };

async function withModel(reply: string | null, run: () => Promise<void>): Promise<void> {
  const original = globalThis.fetch, key = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test";
  resetPhraseState();
  globalThis.fetch = (async () => reply === null ? new Response("", { status: 429 }) : Response.json({ choices: [{ message: { content: reply } }] })) as typeof globalThis.fetch;
  try { await run(); } finally { globalThis.fetch = original; process.env.GROQ_API_KEY = key; resetPhraseState(); }
}

test("the model's knowledge is added after a cited source, never instead of it", async () => {
  await withModel('{"answer":"Delhi is the capital territory of India with over twenty million people.","basis":"knowledge"}', async () => {
    const r = await directResearch("what is the situation in delhi", { ...found }) as unknown as Record<string, unknown>;
    assert.deepEqual([r.verdict, (r.citations as unknown[]).length], ["evidence", 1]);
    assert.match(String(r.answer), /^A study of cervical cancer screening in Delhi\. General knowledge from a language model \(Groq\), not from the source cited: Delhi is/);
    assert.deepEqual(await directResearch("Does screening prevent cervical cancer?", { ...found }), found, "a medical question keeps its cited answer as it is");
  });
});

test("a registry record is never replaced, and an absence is never asserted", async () => {
  const trial = { ...found, trials: [{ id: "NCT07846865" }] };
  await withModel('{"answer":"No phase 3 trials of tirzepatide for sleep apnea have been completed or published.","basis":"knowledge"}', async () => {
    assert.deepEqual(await directResearch("Is tirzepatide useful in obstructive sleep apnea?", trial), trial);
    const none = { ...found, verdict: "no_evidence", citations: [] };
    assert.deepEqual(await directResearch("Is tirzepatide useful in obstructive sleep apnea?", none), none);
    assert.deepEqual(await directResearch("Has tirzepatide been approved for sleep apnea?", none), none, "approval is a matter of record");
    assert.deepEqual(await directResearch("What phase 3 trials have tested tirzepatide for sleep apnea?", none), none);
  });
  for (const s of ["There is no evidence that it works.", "It has not been approved in Europe.", "It hasn't yet been tested in adults.", "Such trials do not exist.", "Neither published clinical trials nor reviews cover it.", "None is known.", "Evidence is lacking for this use.", "It remains untested in adults.", "Only phase 2 data exist.", "The drug is still investigational."]) assert.ok(assertsAbsence(s), s);
  for (const s of ["The sky is blue because air scatters short wavelengths more.", "There is no single cause of the war.", "Insulin does not cross the blood-brain barrier freely."]) assert.ok(!assertsAbsence(s), s);
});

test("where nothing was found, the answer is labelled as the model's knowledge", async () => {
  await withModel('{"answer":"HbA1c 7% NGSP is about 53 mmol/mol IFCC. The LOINC code is 4548-4.","basis":"knowledge"}', async () => {
    const r = await directResearch("Convert HbA1c 7% to mmol/mol", { ...found, verdict: "no_evidence", citations: [] }) as unknown as Record<string, unknown>;
    assert.equal(r.verdict, "knowledge");
    assert.equal(r.model_written, true);
    assert.deepEqual(r.citations, []);
    assert.equal(r.brief, "HbA1c 7% NGSP is about 53 mmol/mol IFCC.");
  });
});

test("an answer from the evidence keeps the citations", async () => {
  await withModel('{"answer":"Screening faces staffing and awareness barriers in South Delhi.","basis":"evidence"}', async () => {
    const r = await directResearch("What limits cervical screening in Delhi?", { ...found }) as unknown as Record<string, unknown>;
    assert.equal(r.verdict, "evidence");
    assert.equal((r.citations as unknown[]).length, 1);
    assert.match(String(r.reason), /^Screening faces .* A study of cervical cancer/);
  });
});

test("without a model, and for a trial count or a registry number, the route's own answer stands", async () => {
  await withModel(null, async () => { assert.deepEqual(await directResearch("Why is the sky blue?", { ...found }), found); });
  await withModel('{"answer":"Something else entirely goes here now.","basis":"knowledge"}', async () => {
    for (const q of ["How many clinical trials study long COVID?", "What did trial NCT04375800 find?"]) assert.deepEqual(await directResearch(q, { ...found }), found);
  });
});

test("a reply that is cut off or empty is refused", () => {
  assert.equal(directFrom('{"answer":"Too short.","basis":"knowledge"}'), null);
  assert.equal(directFrom('{"answer":"This sentence has no end and so is","basis":"knowledge"}'), null);
});
