import assert from "node:assert/strict";
import { test } from "node:test";
import { askedItem, filingAsk } from "../src/filings";

const now = new Date("2026-12-25T00:00:00Z");

test("an 8-K asked about an event is matched on its item", () => {
  assert.deepEqual(askedItem("Did Intel file an 8-K about a CEO change in 2025?")?.[0], "5.02");
  assert.equal(askedItem("Has Acme reported a cybersecurity incident?")?.[0], "1.05");
  assert.equal(askedItem("Has Microsoft filed any 8-K in December 2026?"), null);
});

test("a possessive names the issuer, not the filing", () => {
  assert.equal(filingAsk("What is Amazon's most recent SEC filing?", "", "", now).company, "Amazon");
  const proxy = filingAsk("When was Alphabet's last proxy statement filed?", "", "", now);
  assert.deepEqual([proxy.company, proxy.form], ["Alphabet", "DEF 14A"]);
});
