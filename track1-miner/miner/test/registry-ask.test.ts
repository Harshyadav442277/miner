import { test } from "node:test";
import assert from "node:assert/strict";
import { recordCurrent, registrySubject } from "../src/registry";
import { countryAsked, jurisdictionCode } from "../src/registry-ask";

// Requests routed to CORPORATE_REGISTRY_LOOKUP, 19-26 December 2026; each found no record or named no company.
const ROUTED: Array<[string, string, string | null]> = [
  ["What is the company number of Tesco PLC in the United Kingdom, and is it active?", "Tesco PLC", "GB"],
  ["Look up LEI and active status of Apple Inc.", "Apple Inc.", null],
  ["Is Equinor ASA of Norway still active, and what is its company number?", "Equinor ASA", null],
  ["Is Siemens Aktiengesellschaft, a company in Germany, still active, and what is its LEI?", "Siemens Aktiengesellschaft", "DE"],
  ["Is Allianz SE, a company in Germany, still active, and what is its LEI?", "Allianz SE", "DE"],
  ["Look up corporate registry status for Apple Inc (AAPL) in the US.", "Apple Inc", "US"],
  ["[CORPORATE_REGISTRY_LOOKUP_GENERAL] Verify Microsoft Corporation in Washington US", "Microsoft Corporation", "US"],
  ["Find the registry identity of New Enterprise Associates 19, L.P. in US.", "New Enterprise Associates 19, L.P.", "US"],
  ["Confirm active statutory trade-register status and registration number of Nokia Oyj in Finland.", "Nokia Oyj", "FI"],
  ["Look up corporate registry status for Equinor ASA (Norway org.nr 923609016).", "Equinor ASA", "NO"],
  ["Using Robert Bosch GmbH as an illustrative vendor, assess its registration.", "Robert Bosch GmbH", null],
  ["Is Kongsberg Gruppen ASA an active company in its register?", "Kongsberg Gruppen ASA", null],
  ["Is Bank of America Corporation active?", "Bank of America Corporation", null],
];

test("a company is read out of the ordinary ways to ask, as a question or as the company sent", () => {
  for (const [q, name, country] of ROUTED) {
    assert.deepEqual([registrySubject(q).name, registrySubject(q).country], [name, country], q);
    assert.equal(registrySubject(q, q).name, name, `sent as the company: ${q}`);
  }
  assert.equal(registrySubject("", "Kraken (Payward, Inc.)", "", "United States").name, "Kraken (Payward, Inc.)");
  assert.equal(registrySubject("", "New Enterprise Associates 19, L.P.").name, "New Enterprise Associates 19, L.P.");
  assert.equal(registrySubject("", "Find Technologies Ltd").name, "Find Technologies Ltd");
});

test("a jurisdiction sent by name is a code, whichever country it is", () => {
  assert.deepEqual(["Estonia", "Sweden", "Netherlands", "Delaware", "Washington, US", "the United Kingdom", "Brazil", "nowhere"].map(jurisdictionCode), ["EE", "SE", "NL", "US-DE", "US-WA", "GB", "BR", null]);
  assert.equal(countryAsked("Is Bank of China Limited active?"), null);
  assert.equal(countryAsked("Is Air France KLM active?"), null);
  assert.equal(countryAsked("Is it in the Norwegian register?"), "NO");
});

test("an issued LEI inside its renewal date is kept up; a lapsed or overdue one is not", () => {
  const rec = (status: string, updated: string, renewal?: string) => ({ attributes: { registration: { status, lastUpdateDate: updated, nextRenewalDate: renewal } } }) as unknown as Parameters<typeof recordCurrent>[0];
  const now = new Date("2026-12-26T00:00:00Z");
  assert.equal(recordCurrent(rec("ISSUED", "2025-11-21T00:00:00Z", "2027-11-30T00:00:00Z"), now), true);
  assert.equal(recordCurrent(rec("ISSUED", "2025-11-21T00:00:00Z", "2026-11-30T00:00:00Z"), now), false);
  assert.equal(recordCurrent(rec("LAPSED", "2026-11-21T00:00:00Z", "2027-11-30T00:00:00Z"), now), false);
});
