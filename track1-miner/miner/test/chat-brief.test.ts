/** /chat briefs and clarifications: fixes found by replaying the 2026-12-06 baseline replies through the new guards. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { chat } from "../src/genai";
import { briefBroken, clarification, clippedForecast, forecastFallback, shortBrief } from "../src/chat-claims";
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

// The three replies production served broken or empty briefs for on 2026-12-28 (basis "forecast").
const MARS = "Unlikely: no space agency has a funded, confirmed plan to land humans on Mars by 2030. NASA's Artemis program is still focused on returning to the Moon.";
const FOLDABLE = "Likely: Apple has been widely reported to be actively developing foldable display technology, with multiple supply-chain reports pointing to a foldable iPhone.";

test("chat: a forecast brief is not cut inside a pair of adjectives, and names the question when no clause fits", async () => {
  await withReply(JSON.stringify({ brief: "Unlikely: no space agency has a funded.", reply: MARS, verdict: "Unlikely" }), async () => {
    const a = await chat("Will humans land on Mars by 2030?", "", NOW);
    assert.equal(a.brief, 'Unlikely: no to "Will humans land on Mars by 2030?"');
    assert.equal(a.reply, MARS);
  });
  await withReply(JSON.stringify({ brief: "Likely: Apple has been widely reported to be actively.", reply: FOLDABLE, verdict: "Likely" }), async () => {
    const a = await chat("Will Apple release a foldable iPhone?", "", NOW);
    assert.equal(a.brief, 'Likely: yes to "Will Apple release a foldable iPhone?"');
    assert.ok(String(a.brief).length <= 80);
  });
});

test("chat: the question is named only when it is short and has a yes or a no", () => {
  const body = "Likely: Apple has been widely reported to be actively developing foldable display technology for a phone of its own.";
  const generic = "Likely: the forecast favors this outcome.";
  assert.equal(forecastFallback(body, "Likely", "Will Apple or Samsung ship more phones?"), generic);
  assert.equal(forecastFallback(body, "Likely", `Will Apple release a foldable iPhone ${"very ".repeat(12)}soon?`), generic);
  assert.equal(forecastFallback(body, "Likely"), generic);
  assert.equal(forecastFallback(body, "Uncertain", "Will Apple release a foldable iPhone?"), "Uncertain: there is too little evidence for a firm prediction.");
  // A noun before a comma ends a whole clause, whatever its ending.
  for (const [end, after] of [["a myth", "and no study supports it"], ["a deal", "reached last week"], ["the Fed", "worried about prices"],
    ["a trial", "scheduled for May"], ["no need", "given current supply"], ["a ruling", "expected in June"], ["the public", "including voters"]]) {
    assert.equal(clippedForecast(`Unlikely: there is ${end}.`, `Unlikely: there is ${end}, ${after}.`), false, end);
  }
  assert.equal(clippedForecast("Unlikely: no agency has a funded.", "Unlikely: no agency has a funded, confirmed plan."), true);
});
