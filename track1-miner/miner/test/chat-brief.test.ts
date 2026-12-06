/** /chat briefs and clarifications: fixes found by replaying the 2026-12-06 baseline replies through the new guards. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { chat } from "../src/genai";
import { briefBroken, clarification, shortBrief } from "../src/chat-claims";
import { resetPhraseState } from "../src/llm";

const NOW = new Date("2026-12-06T12:00:00Z");

async function withReply(content: string, run: (calls: number) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  let calls = 0;
  process.env.GROQ_API_KEY = "test-key";
  resetPhraseState();
  globalThis.fetch = (async () => {
    calls++;
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
  }) as typeof fetch;
  try { await run(0); } finally {
    globalThis.fetch = real;
    delete process.env.GROQ_API_KEY;
    resetPhraseState();
  }
  void calls;
}

test("chat: a pronoun used as a determiner is not a question with no subject", () => {
  assert.equal(clarification("Will you remember this conversation tomorrow?"), null);
  assert.equal(clarification("What is this book about?"), null);
  assert.match(clarification("How long does it take?") ?? "", /What do you mean/);
});

test("chat: a long first sentence is cut at a clause, never on a dangling word (replay: W10)", () => {
  const first = "Uncertain: Apple has not announced a foldable iPhone and plans are speculative, making it unclear whether such a device will appear in 2027.";
  assert.equal(shortBrief(first), "Uncertain: Apple has not announced a foldable iPhone and plans are speculative.");
  assert.equal(briefBroken(shortBrief("Uncertain: Apple has not announced a foldable iPhone and plans are speculative making it unclear whether it will appear.")), false);
  assert.equal(shortBrief("The ball costs $0.05."), "The ball costs $0.05.");
});

test("chat: a brief the model ended with a full stop is a brief, not a cut-off (replay: M05, W10)", async () => {
  await withReply(JSON.stringify({ brief: "No, 391 is not a prime number.", reply: "No, 391 is not a prime number; it equals 17 x 23, so it has other divisors.", verdict: null }), async () => {
    const a = await chat("Is 391 a prime number?", "", NOW);
    assert.equal(a.brief, "No, 391 is not a prime number.");
  });
});
