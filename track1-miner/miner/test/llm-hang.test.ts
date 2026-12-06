import { test } from "node:test";
import assert from "node:assert/strict";
import { phrase, resetPhraseState } from "../src/llm";

test("llm: a first model that never answers leaves time for the second (long request)", async () => {
  const real = globalThis.fetch;
  const models: string[] = [];
  process.env.GROQ_API_KEY = "test-key";
  resetPhraseState();
  globalThis.fetch = ((_url: string, init: { body: string; signal: AbortSignal }) => new Promise<Response>((resolve, reject) => {
    models.push((JSON.parse(init.body) as { model: string }).model);
    if (models.length === 1) { init.signal.addEventListener("abort", () => reject(new Error("aborted"))); return; }
    resolve(new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"ok"}' } }] }), { status: 200 }));
  })) as unknown as typeof fetch;
  const keepAlive = setInterval(() => {}, 100);
  try {
    const out = await phrase({ system: "s", user: "hang-test", maxTokens: 50, long: true, json: true, deadlineMs: 4_000, clean: (r) => r });
    assert.equal(out, '{"reply":"ok"}', "the second model answered");
    assert.deepEqual(models, ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]);
  } finally {
    clearInterval(keepAlive);
    globalThis.fetch = real;
    delete process.env.GROQ_API_KEY;
    resetPhraseState();
  }
});
