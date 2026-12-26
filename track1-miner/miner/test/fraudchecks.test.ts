import { test } from "node:test";
import assert from "node:assert/strict";
import { assessStatedCheck, luhnValid } from "../src/fraudchecks";
import { assessFraud } from "../src/fraud";

test("a card number that fails its check digit is high risk and is not echoed", async () => {
  assert.equal(luhnValid("4532015112830366"), true);
  const r = await assessFraud("Assess fraud risk for card 4532015112830367 failing Luhn check.");
  assert.equal(r.verdict, "high_risk");
  assert.match(r.reason, /fails the Luhn check/);
  assert.doesNotMatch(JSON.stringify(r), /4532015112830367/);
});

test("a stated Luhn failure that is wrong is said to be wrong", () => {
  assert.match(assessStatedCheck("card 4532015112830366 failing Luhn check")!.reason, /passes the Luhn check/);
});

test("a one-entry pass recorded twice is fraud; one use is not judged here", async () => {
  const r = await assessFraud(
    "Sample ticket scan: seat pass T-118 allows one entry. The gate log shows it entered at 18:02 and again at 18:05 with no exit between. Is the second entry fraudulent or genuine?",
  );
  assert.equal(r.verdict, "high_risk");
  assert.match(r.reason, /18:02 and 18:05/);
  assert.equal(assessStatedCheck("A pass allows one entry. It entered at 18:02 and was not used again."), null);
});

test("a gift or loyalty card number is not judged by a payment card's check digit", () => {
  assert.equal(assessStatedCheck("Is gift card number 4532015112830367 valid?"), null);
});
