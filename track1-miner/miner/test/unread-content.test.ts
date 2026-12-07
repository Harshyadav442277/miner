import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTranslation } from "../src/translate";

test("a translation that is a small fraction of a long text is not served as the whole text", () => {
  // Held-out H179: 3,000 characters in, one sentence out, verdict "translated" at 0.9.
  const source = "The quick brown fox jumps over the lazy dog. ".repeat(60);
  assert.equal(cleanTranslation("Le renard brun rapide saute par-dessus le chien paresseux.", source), null);
});

test("a compact script is not mistaken for a cut translation, and short texts are not measured", () => {
  const source = "Our offices will be closed on Friday for maintenance, and will reopen on Monday morning. ".repeat(8);
  const chinese = "我们的办公室周五因维护关闭，周一上午重新开放。".repeat(8);
  assert.equal(cleanTranslation(chinese, source), chinese);
  assert.equal(cleanTranslation("好", "That is perfectly fine with me, thank you."), "好");
});
