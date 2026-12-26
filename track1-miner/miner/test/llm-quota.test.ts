import { test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handleRequest } from "../src/handler";
import { phrase, resetPhraseState } from "../src/llm";
import { blocked, cdnMaxAge, noteReply, resetQuota, sparePolish } from "../src/llm-quota";

const left = (n: number, limit = 100): Record<string, string> =>
  ({ "x-ratelimit-limit-requests": String(limit), "x-ratelimit-remaining-requests": String(n) });

/** Runs `fn` with a key, no LLM_POLISH override and a stubbed Groq that answers with `reply`. */
async function withGroq(reply: (model: string) => Response, fn: (models: string[]) => Promise<void>): Promise<void> {
  const real = globalThis.fetch, polish = process.env.LLM_POLISH;
  const models: string[] = [];
  delete process.env.LLM_POLISH;
  process.env.GROQ_API_KEY = "test-key";
  resetPhraseState();
  globalThis.fetch = (async (_u: string, init: { body: string }) => {
    const model = (JSON.parse(init.body) as { model: string }).model;
    models.push(model);
    return reply(model);
  }) as unknown as typeof fetch;
  try { await fn(models); } finally {
    globalThis.fetch = real;
    delete process.env.GROQ_API_KEY;
    if (polish !== undefined) process.env.LLM_POLISH = polish;
    resetPhraseState();
  }
}
const said = (text: string, headers: Record<string, string>): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200, headers });

test("quota: a polishing call is not made until Groq has said that most of the day is left", async () => {
  await withGroq(() => said("Fine.", left(80)), async (models) => {
    assert.equal(await phrase({ system: "s", user: "a", polish: true }), null);
    assert.equal(models.length, 0, "a new instance knows nothing, so it spends nothing");
    assert.equal(await phrase({ system: "s", user: "b" }), "Fine.", "a call with no other answer goes through");
    assert.equal(await phrase({ system: "s", user: "c", polish: true }), "Fine.");
    assert.equal(models.length, 2);
    assert.equal(models[1], models[0], "only the model known to have room");
  });
});

test("quota: with half the day spent only calls that have no other answer reach the model", async () => {
  await withGroq(() => said("Fine.", left(50)), async (models) => {
    assert.equal(await phrase({ system: "s", user: "a" }), "Fine.");
    assert.equal(await phrase({ system: "s", user: "b", polish: true }), null);
    assert.equal(await phrase({ system: "s", user: "c" }), "Fine.");
    assert.equal(models.length, 2);
  });
});

test("quota: one long request refused for the day does not stop the models that still have room", async () => {
  await withGroq((m) => (m === "openai/gpt-oss-120b" ? new Response("{}", { status: 429, headers: { "retry-after": "864" } }) : said("Fine.", left(20))), async (models) => {
    for (const user of ["a", "b", "c", "d"]) assert.equal(await phrase({ system: "s", user, long: true, maxTokens: 1_800 }), "Fine.");
    assert.equal(models.filter((m) => m === "openai/gpt-oss-120b").length, 1);
    assert.equal(models.length, 5, "four writing calls in a minute all answer; the in-process budget refused the third");
  });
});

test("quota: a 429 blocks until retry-after, for a minute without one, and missing headers record nothing", () => {
  resetQuota();
  noteReply("m", 429, new Headers({ "retry-after": "120" }), 1_000);
  assert.equal(blocked("m", 120_999), true);
  assert.equal(blocked("m", 121_000), false);
  noteReply("n", 429, new Headers(), 1_000);
  assert.equal(blocked("n", 60_999), true);
  assert.equal(blocked("n", 61_000), false);
  const polish = process.env.LLM_POLISH;
  delete process.env.LLM_POLISH;
  noteReply("n", 200, new Headers());
  assert.equal(sparePolish("n"), false);
  noteReply("n", 200, new Headers(left(400_000, 500_000)));
  assert.equal(sparePolish("n"), true, "the reserve is half of whatever the plan allows");
  if (polish !== undefined) process.env.LLM_POLISH = polish;
  resetQuota();
});

test("cdn: only a complete answer from a repeatable route is kept", () => {
  assert.equal(cdnMaxAge("/translate", 200, { verdict: "translated" }), "max-age=86400");
  assert.equal(cdnMaxAge("/translate", 200, { verdict: "unknown", error: "upstream_unavailable" }), null);
  assert.equal(cdnMaxAge("/generate", 200, { verdict: "insufficient_input" }), null);
  assert.equal(cdnMaxAge("/translate", 200, { verdict: "translated", error: "incomplete_translation" }), null);
  assert.equal(cdnMaxAge("/chat", 200, { verdict: "answered" }), null, "a chat answer can depend on the day");
  assert.equal(cdnMaxAge("/crypto-price", 200, { verdict: "price" }), null);
  assert.equal(cdnMaxAge("/translate", 500, { verdict: "translated" }), null);
  assert.equal(cdnMaxAge(undefined, 200, { verdict: "translated" }), null);
});

test("cdn: a translation is marked for the CDN without no-store, and an outage is not kept", async () => {
  const get = (url: string) => new Promise<Record<string, unknown>>((resolve) => {
    let headers: Record<string, unknown> = {};
    handleRequest({ method: "GET", url, headers: {} } as unknown as IncomingMessage,
      { writeHead(_s: number, h: Record<string, unknown>) { headers = h; }, end() { resolve(headers); } } as unknown as ServerResponse);
  });
  await withGroq(() => said("Bonjour a tous", left(80)), async () => {
    const h = await get("/translate?query=" + encodeURIComponent('Translate "Hello everyone here" into French'));
    assert.equal(h["vercel-cdn-cache-control"], "max-age=86400");
    assert.doesNotMatch(String(h["cache-control"]), /no-store/);
  });
  await withGroq(() => new Response("{}", { status: 429 }), async () => {
    const h = await get("/translate?query=" + encodeURIComponent('Translate "The market opens at nine" into French'));
    assert.equal(h["vercel-cdn-cache-control"], undefined);
    assert.equal(h["cache-control"], "no-store");
  });
});
