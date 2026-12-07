import { test } from "node:test";
import assert from "node:assert/strict";
import { translate } from "../src/translate";
import { groqReply, withGroqKey } from "./groq-fixtures";

/** `translate()` with the model answering `reply`; returns the result and how many model calls were made. */
async function answered(question: string, reply: string) {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return groqReply(reply); }) as typeof fetch;
  try {
    return { r: await withGroqKey(() => translate(question)), calls };
  } finally {
    globalThis.fetch = real;
  }
}

test("a translation that is a small fraction of a long text is reported as incomplete, not served and not called an outage", async () => {
  // Held-out H179: 3,000 characters in, one sentence out, verdict "translated" at 0.9.
  const source = "The quick brown fox jumps over the lazy dog. ".repeat(60).trim();
  const { r, calls } = await answered(`Translate to French: "${source}"`, "Le renard brun rapide saute par-dessus le chien paresseux.");
  assert.equal(r.verdict, "unknown");
  assert.equal(r.translation, null);
  assert.equal(r.error, "incomplete_translation");
  assert.match(r.reason, /only part/);
  assert.equal(calls, 1, "no second model is spent on it");
});

test("a compact script is not mistaken for a cut translation, and short texts are not measured", async () => {
  const source = "Our offices will be closed on Friday for maintenance, and will reopen on Monday morning. ".repeat(8).trim();
  const chinese = "我们的办公室周五因维护关闭，周一上午重新开放。".repeat(8);
  assert.equal((await answered(`Translate into Chinese: "${source}"`, chinese)).r.translation, chinese);
  assert.equal((await answered('Translate "That is perfectly fine with me, thank you." into Chinese.', "好")).r.translation, "好");
});
