import { test } from "node:test";
import assert from "node:assert/strict";
import { securityReview } from "../src/securityreview";

test("a target only asked about, with no finding, is not called secure", async () => {
  const real = globalThis.fetch;
  const key = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ summary: "Secure: no specific code is described.", findings: [] }) }, finish_reason: "stop" }] }),
    { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
  try {
    const r = await securityReview("", "Will anacron backdoor impact Linux systems?");
    assert.equal(r.verdict, "insufficient_input");
    assert.match(r.reason, /^No verdict:/);
    assert.doesNotMatch(r.reason, /Secure:/);
  } finally {
    globalThis.fetch = real;
    if (key === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = key;
  }
});
