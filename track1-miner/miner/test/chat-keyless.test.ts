import { test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { chat } from "../src/genai";
import { chatMaxAge, definedThing, explains, referenceQuestion, sumReply } from "../src/chat-keyless";
import { handleRequest } from "../src/handler";
import { resetPhraseState } from "../src/llm";

const NOW = new Date("2026-12-26T00:00:00Z");
const SUMMARY = { type: "standard", title: "Photosynthesis", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Photosynthesis" } },
  extract: "Photosynthesis is a system of biological processes by which organisms convert light energy into chemical energy. It sustains most life on Earth. A third sentence is not quoted." };

/** Every model answers 429; Wikipedia answers `summary` (404 when null) and no search result. Returns the hosts asked. */
async function withoutModel(summary: unknown, run: (hosts: string[]) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  const hosts: string[] = [];
  process.env.GROQ_API_KEY = "test-key";
  resetPhraseState();
  globalThis.fetch = (async (url: string) => {
    const u = new URL(String(url));
    hosts.push(u.hostname);
    if (u.hostname === "api.groq.com") return new Response("{}", { status: 429 });
    if (u.pathname.startsWith("/api/rest_v1/page/summary/")) return summary ? new Response(JSON.stringify(summary)) : new Response("{}", { status: 404 });
    return new Response(JSON.stringify({ query: {} }));
  }) as typeof fetch;
  try { await run(hosts); } finally { globalThis.fetch = real; delete process.env.GROQ_API_KEY; resetPhraseState(); }
}

test("a sum is exact and spends no request at all", async () => {
  const cases: Array<[string, string | null]> = [["What is 17 times 23?", "17 × 23 is 391."], ["what's 15% of 240?", "15% of 240 is 36."], ["0.1 + 0.2", "0.1 + 0.2 is 0.3."], ["Calculate 1,250 * 4", "1,250 × 4 is 5,000."],
    ["What is 10 divided by 4?", "10 / 4 is 2.5."], ["What is 1 divided by 3?", "1 / 3 is about 0.3333333333."], ["What is 5 / 0?", "Division by zero is undefined."], ["1234567 * 7654321", "1,234,567 × 7,654,321 is 9,449,772,114,007."], ["7 minus 12", "7 - 12 is -5."],
    ["What is 9/11?", null], ["What is 24/7?", null], ["2026-12", null], ["What is 17 times 23 plus 4?", null], ["What is 999999999999 times 999999999999?", null]];
  for (const [q, said] of cases) assert.equal(sumReply(q)?.brief ?? null, said, q);
  await withoutModel(null, async (hosts) => {
    assert.equal((await chat("What is 17 times 23?", "", NOW)).basis, "computed");
    assert.deepEqual(hosts, []);
  });
});

test("with no model, a definition is quoted from its own article, named, never passed off as a model's reply", async () => {
  await withoutModel(SUMMARY, async () => {
    const r = await chat("What is photosynthesis?", "", NOW);
    assert.equal(r.error, undefined);
    assert.equal(r.basis, "reference");
    assert.match(String(r.reply), /^Photosynthesis is a system .* on Earth\. Source: Wikipedia, "Photosynthesis"/);
    assert.doesNotMatch(String(r.reply), /third sentence/);
    assert.deepEqual(r.sources, ["https://en.wikipedia.org/wiki/Photosynthesis"]);
    assert.ok(String(r.brief).length <= 80 && /\.$/.test(String(r.brief)), String(r.brief));
  });
});

test("with no model, what an article cannot answer is still an outage", async () => {
  await withoutModel({ ...SUMMARY, type: "disambiguation" }, async () => {
    assert.equal((await chat("What is Mercury?", "", NOW)).error, "upstream_unavailable");
  });
  await withoutModel({ ...SUMMARY, title: "List of capitals of France", extract: "This is a chronological list of capitals of France." }, async () => {
    assert.equal((await chat("What is the capital of France?", "", NOW)).error, "upstream_unavailable");
  });
  await withoutModel(SUMMARY, async (hosts) => {
    for (const q of ["Will Bitcoin pass $200k in 2027?", "What should I eat before a marathon?", "Write a poem about photosynthesis", "What is the best laptop?", "Explain photosynthesis. Then list three uses."]) {
      const r = await chat(q, "", NOW);
      assert.equal(r.error, "upstream_unavailable", q);
      assert.equal(r.reply, null);
    }
    assert.ok(!hosts.includes("en.wikipedia.org"));
  });
});

test("which questions an article may answer", () => {
  for (const q of ["What is photosynthesis?", "Who was Ada Lovelace?", "Why is the sky blue?", "tell me about the French Revolution"]) assert.equal(referenceQuestion(q, NOW), true, q);
  for (const q of ["Who is the CEO of Nvidia?", "What is the latest Python version?", "Who won the 2026 World Cup?", "How do I reset my router?", "What is the difference between TCP and UDP?", "¿Qué es la fotosíntesis?", "What happened today?"]) assert.equal(referenceQuestion(q, NOW), false, q);
  assert.equal(definedThing("Who was Ada Lovelace?"), "Ada Lovelace");
  assert.equal(definedThing("What is the French Revolution?"), "French Revolution");
  assert.equal(definedThing("Why is the sky blue?"), null);
});

test("with no model, a why question is quoted only from a passage that gives the reason", () => {
  const ice = "Ice is water that is frozen into a solid state, typically forming at or below temperatures of 0 °C.";
  assert.equal(explains(ice, "Why does ice float on water?"), false);
  assert.equal(explains("Ice floats on water because it is less dense than liquid water.", "Why does ice float on water?"), true);
  assert.equal(explains("The sky appears blue because air scatters short wavelengths most.", "Why is the sky blue?"), true);
  assert.equal(explains("The sky is the view upward from the surface of the Earth.", "Why is the sky blue?"), false);
  assert.equal(explains(ice, "What is ice?"), true);
});

test("the CDN keeps a chat answer only when it does not depend on the day", async () => {
  const ok = { basis: "model", reply: "Recursion is a function calling itself.", confidence: 0.7 };
  assert.equal(chatMaxAge("Explain recursion", 200, ok, NOW), "max-age=86400");
  assert.equal(chatMaxAge("What is 2+2?", 200, { ...ok, basis: "computed" }, NOW), "max-age=86400");
  for (const [message, body] of [["What day is it?", ok], ["Who is the CEO of Apple?", ok], ["Explain recursion", { ...ok, reply: "As of 2026 it is common." }], ["Explain recursion", { ...ok, confidence: 0.4 }],
    ["Will it rain?", { ...ok, verdict: "Uncertain" }], ["Explain recursion", { ...ok, basis: "model_with_retrieved_context" }], ["Explain recursion", { ...ok, basis: "reference" }],
    ["Explain recursion", { ...ok, error: "upstream_unavailable" }], ["", ok]] as const) assert.equal(chatMaxAge(message, 200, body, NOW), null, message);
  const headers = await new Promise<Record<string, unknown>>((resolve) => {
    let h: Record<string, unknown> = {};
    handleRequest({ method: "GET", url: "/chat?message=" + encodeURIComponent("What is 17 times 23?"), headers: {} } as unknown as IncomingMessage,
      { writeHead(_s: number, x: Record<string, unknown>) { h = x; }, end() { resolve(h); } } as unknown as ServerResponse);
  });
  assert.equal(headers["vercel-cdn-cache-control"], "max-age=86400");
});
