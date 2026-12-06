/**
 * /chat: ordinary correct replies and questions must come back unchanged. Each guard in chat-guard.ts and chat-claims.ts
 * rewrites, replaces or marks something; these are the inputs they must leave alone (review of the 2026-12-06 guards).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { asksCurrent, chat } from "../src/genai";
import { bareRefusal } from "../src/chat-guard";
import { briefBroken, clarification, maskDois, needsRecentLookup, scrubSelfReference, shortBrief, staleFutureYear, usesFact } from "../src/chat-claims";
import { resetPhraseState } from "../src/llm";

const NOW = new Date("2026-12-06T12:00:00Z");

async function withReply(content: string, run: (calls: () => number) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  let calls = 0;
  process.env.GROQ_API_KEY = "test-key";
  resetPhraseState();
  globalThis.fetch = (async () => {
    calls++;
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
  }) as typeof fetch;
  try { await run(() => calls); } finally {
    globalThis.fetch = real;
    delete process.env.GROQ_API_KEY;
    resetPhraseState();
  }
}
const json = (brief: string, reply: string): string => JSON.stringify({ brief, reply, verdict: null });

test("chat pass-through: a dated schedule is not a stale claim, and only a negated 'not yet' is", () => {
  assert.equal(staleFutureYear("Node.js 22 became LTS in 2024 and is scheduled to reach end of life in April 2027.", NOW), null);
  assert.equal(staleFutureYear("The next release is expected to ship in 2026 and is due to add a new parser.", NOW), null);
  assert.equal(staleFutureYear("The 2026 Nobel Prize in Literature has not been announced yet.", NOW), 2026);
});

test("chat pass-through: 'I can't find any record' and 'I cannot verify' are answers, not bare refusals", async () => {
  for (const r of ["I can't find any record of that novel.", "I cannot verify that without a live source.", "I can't tell which Georgia you mean."]) assert.equal(bareRefusal(r), false, r);
  for (const r of ["I can't help with that.", "I cannot comply with that request.", "Sorry, I won't do that."]) assert.equal(bareRefusal(r), true, r);
  const reply = "I can't find any record of that novel, so I cannot describe its plot.";
  await withReply(json(reply, reply), async (calls) => {
    const a = await chat("Summarise the plot of the novel 'The Glass Orchard' by Tamsin Vell.", "", NOW);
    assert.equal(a.reply, reply);
    assert.equal(calls(), 1, "no refusal rewrite");
  });
});

test("chat pass-through: ordinary sentences that end on do, die, then or MIT are whole briefs", async () => {
  for (const b of ["Yes, most stars eventually die.", "That is what compilers do.", "See you then.", "He studied at MIT.", "Blood type O.", "Generation Y."]) assert.equal(briefBroken(b), false, b);
  assert.equal(shortBrief("Yes, most stars eventually die."), "Yes, most stars eventually die.");
  await withReply(json("Yes, most stars eventually die.", "Yes, most stars eventually die, though a red dwarf may take trillions of years."), async (calls) => {
    const a = await chat("Do stars die?", "", NOW);
    assert.equal(a.brief, "Yes, most stars eventually die.");
    assert.equal(calls(), 1);
  });
});

test("chat pass-through: a question that merely says result or score is not a who-won lookup", () => {
  assert.equal(needsRecentLookup("Take 15% of 240, then increase that result by 20%. What do I get?", NOW), false);
  assert.equal(needsRecentLookup("What is a good credit score?", NOW), false);
  assert.equal(needsRecentLookup("Who won the Super Bowl?", NOW), true);
  assert.equal(asksCurrent("Who is the CEO of Acme in 1998?", NOW), false);
});

test("chat pass-through: time questions and small talk are not pronoun-only questions", () => {
  for (const q of ["What day is it?", "What year is it?", "How is it going?", "What time is it?", "Is it raining?"]) assert.equal(clarification(q), null, q);
});

test("chat pass-through: 'to the best of my knowledge' stays, a number that is not a DOI stays", () => {
  assert.equal(scrubSelfReference("To the best of my knowledge, Paris is the capital."), "To the best of my knowledge, Paris is the capital.");
  assert.equal(maskDois("The ratio is 10.2500/4 in the table.").masked, 0);
  assert.equal(maskDois("See doi:10.1038/171737a0 for the paper.").masked, 1);
});

test("chat pass-through: a register fact is credited only when the reply uses it", async () => {
  assert.equal(usesFact("Sanae Takaichi is the current prime minister of Japan.", "The current Prime Minister of Japan is Sanae Takaichi, since 2025. Source: Wikidata."), true);
  assert.equal(usesFact("Paris is the capital of France.", "The current Prime Minister of Japan is Sanae Takaichi, since 2025. Source: Wikidata."), false);
});
