/** A release question is answered with a date (production, 2026-12-25: "iPhone 18" got a sentence without one). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { asksReleaseDate, releaseSentence, releasedProduct } from "../src/release-date";
import { sentences } from "../src/qa";

// The introduction as Wikipedia served it on 2026-12-25.
const INTRO = "The iPhone 18 Pro and iPhone 18 Pro Max are smartphones developed and marketed by Apple. Alongside the iPhone Duo, they form the twentieth generation of the iPhone, succeeding the iPhone 17 Pro and iPhone 17 Pro Max. They were unveiled during the Apple Event at Apple Park in Cupertino, California, on September 9, 2026. The models were released on September 18, 2026.";

test("the dated release sentence is picked from the product's article", () => {
  const q = "When does the iPhone 18 come out?";
  assert.equal(asksReleaseDate(q), true);
  const hit = releaseSentence(releasedProduct(q)!, [{ n: 1, title: "IPhone 18 Pro", text: INTRO }], sentences);
  assert.equal(hit!.sentence, "The models were released on September 18, 2026.");
  assert.equal(releaseSentence("iPhone 17", [{ n: 1, title: "IPhone 18 Pro", text: INTRO }], sentences), null);
  assert.equal(releaseSentence("iPhone 18", [{ n: 1, title: "IPhone 18 Pro", text: sentences(INTRO)[0]! }], sentences), null);
  assert.equal(asksReleaseDate("Who released the iPhone 18?"), false);
});
