import { test } from "node:test";
import assert from "node:assert/strict";

test("a share class is read as written and chosen by name (G423, 2026-12-05)", async () => {
  const { writtenTicker, classTicker, withShareClass, companyMatches } = await import("../src/stockprice");
  assert.equal(writtenTicker("What is the share price of BRK.B?"), "BRK-B");
  assert.equal(writtenTicker("price of BF-B stock"), "BF-B");
  assert.equal(classTicker("VOD.L"), "VOD.L", "an exchange suffix is not a class");
  assert.equal(withShareClass("BRK-B", "A"), "BRK-A");
  assert.equal(withShareClass("GOOGL", "C"), "GOOG");
  assert.equal(withShareClass("AAPL", "B"), null, "a class that cannot be told is not guessed");
  assert.equal(companyMatches("Berkshire Hathaway Class B", "Berkshire Hathaway Inc."), true);
});
