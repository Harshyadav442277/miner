import { test } from "node:test";
import assert from "node:assert/strict";
import { directFrom, directResearch } from "../src/research-direct";
import { resetPhraseState } from "../src/llm";

const found = { subject: "s", verdict: "evidence", confidence: 0.9, reason: "A study of cervical cancer screening in Delhi.", trials: [], citations: [{ title: "x", url: "u" }] };

async function withModel(reply: string | null, run: () => Promise<void>): Promise<void> {
  const original = globalThis.fetch, key = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test";
  resetPhraseState();
  globalThis.fetch = (async () => reply === null ? new Response("", { status: 429 }) : Response.json({ choices: [{ message: { content: reply } }] })) as typeof globalThis.fetch;
  try { await run(); } finally { globalThis.fetch = original; process.env.GROQ_API_KEY = key; resetPhraseState(); }
}

test("evidence on another subject is not cited: the answer is labelled as the model's knowledge", async () => {
  await withModel('{"answer":"HbA1c 7% NGSP is about 53 mmol/mol IFCC. The LOINC code is 4548-4.","basis":"knowledge"}', async () => {
    const r = await directResearch("Convert HbA1c 7% to mmol/mol", { ...found }) as unknown as Record<string, unknown>;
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
