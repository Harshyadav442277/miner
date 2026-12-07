import { test } from "node:test";
import assert from "node:assert/strict";
import { extractContent } from "../src/content";

// Held-out 2026-12-06 (H159, H160): international phone numbers were not extracted, and "GBP 48,500" was not an amount.

test("international phone numbers are extracted with the emails (H159)", () => {
  const e = extractContent("Extract the email addresses and phone numbers from: 'Contact Maria Lopez at maria.lopez@example.com or +34 912 345 678; billing: accounts@example.org, tel 0044 20 7946 0958.'");
  assert.deepEqual(e.fields["emails"], ["maria.lopez@example.com", "accounts@example.org"]);
  assert.deepEqual(e.fields["phones"], ["+34 912 345 678", "0044 20 7946 0958"]);
  assert.match(e.summary, /\+34 912 345 678/);
});

test("a date or an amount is not read as a phone number", () => {
  const e = extractContent("Extract the phone numbers from: 'Paid on 2026-03-14, invoice 48,500 GBP, ref 2026 03 14, call 415-555-0100.'");
  assert.deepEqual(e.fields["phones"], ["415-555-0100"]);
});

test("an amount written with its currency code is an amount, and the parties are the two organisations (H160)", () => {
  const e = extractContent("Extract the parties, amount and date from: 'On 14 March 2026, Northwind Traders agreed to pay Contoso Ltd GBP 48,500 for the delivery of 12 turbines.'");
  const all = JSON.stringify(e.fields);
  assert.match(all, /GBP 48,500/);
  assert.match(all, /Northwind Traders/);
  assert.match(all, /Contoso Ltd/);
  assert.match(all, /14 March 2026|March 14, 2026/);
});

test("a currency code is not a party to an agreement", () => {
  // Production, 2026-12-07: "Parties: Contoso Ltd and Fabrikam Inc and GBP."
  const e = extractContent("Extract the parties and amount: This agreement is between Contoso Ltd and Fabrikam Inc for GBP 12,500.");
  const parties = JSON.stringify(e.fields["parties"]);
  assert.match(parties, /Contoso Ltd/);
  assert.match(parties, /Fabrikam Inc/);
  assert.doesNotMatch(parties, /GBP/);
  assert.match(JSON.stringify(e.fields["amount"]), /GBP 12,500/);
});
