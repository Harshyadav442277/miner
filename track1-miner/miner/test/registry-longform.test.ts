import { test } from "node:test";
import assert from "node:assert/strict";
import { registryIntentFields } from "../src/intent-fields";
import { leadSentence } from "../src/envelope";
import { askedSentence, longForms, lookupRegistry, rankRecords } from "../src/registry";

// "Siemens AG" found no record on 2026-11-08: GLEIF's search returned Siemens Energy AG and its siblings, and the
// register names the company "Siemens Aktiengesellschaft".

test("a trailing legal-form abbreviation has its long forms", () => {
  assert.deepEqual(longForms("Siemens AG"), ["Siemens Aktiengesellschaft"]);
  assert.deepEqual(longForms("Robert Bosch GmbH"), ["Robert Bosch Gesellschaft mit beschränkter Haftung"]);
  assert.deepEqual(longForms("Banco Santander, S.A."), ["Banco Santander Société Anonyme", "Banco Santander Sociedad Anónima"]);
  assert.deepEqual(longForms("Shell plc"), ["Shell Public Limited Company"]);
  assert.deepEqual(longForms("Toyota KK"), ["Toyota Kabushiki Kaisha"]);
  assert.deepEqual(longForms("Deutsche Bank"), [], "no legal form, nothing to expand");
  assert.deepEqual(longForms("AG"), [], "a bare legal form is no name");
});

const record = (id: string, name: string) => ({
  id,
  attributes: {
    lei: id,
    entity: {
      legalName: { name }, legalAddress: { addressLines: ["Werner-von-Siemens-Str. 1"], city: "München", country: "DE" },
      registeredAt: { id: "RA000250" }, registeredAs: "HRB 6684", jurisdiction: "DE", category: "GENERAL",
      legalForm: { id: "8888", other: "Aktiengesellschaft" }, status: "ACTIVE", creationDate: null,
    },
    registration: { status: "ISSUED" },
  },
});

test("the long form is searched when the short form finds no record of that name", async (t) => {
  const original = globalThis.fetch;
  const searched: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const u = decodeURIComponent(String(url));
    if (u.includes("registration-authorities")) return Response.json({ data: { attributes: { internationalOrganizationName: "Amtsgericht München" } } });
    if (u.includes("parent")) return new Response("", { status: 404 });
    if (u.includes("filter[entity.legalName]=")) {
      searched.push(u.split("filter[entity.legalName]=")[1]!.split("&")[0]!);
      return Response.json({ data: u.includes("Aktiengesellschaft") ? [record("W38RGI023J3WT1HWRP32", "Siemens Aktiengesellschaft")]
        : [record("E1", "Siemens Energy AG"), record("H1", "Siemens Healthineers AG")] });
    }
    return new Response("", { status: 503 });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const r = await lookupRegistry("Is Siemens AG an active registered company?");
  assert.equal(r.verdict, "found", r.reason);
  assert.equal(r.legal_name, "Siemens Aktiengesellschaft");
  assert.equal(r.lei, "W38RGI023J3WT1HWRP32");
  assert.deepEqual(searched, ["Siemens AG", "Siemens Aktiengesellschaft"]);
});

test("a long form of exactly the asked name outranks a longer name the short form found", async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = decodeURIComponent(String(url));
    if (u.includes("registration-authorities") || u.includes("parent")) return new Response("", { status: 404 });
    if (u.includes("filter[entity.legalName]=")) {
      return Response.json({ data: u.includes("Gesellschaft mit") ? [record("BOSCH", "Robert Bosch Gesellschaft mit beschränkter Haftung")]
        : [record("KH", "Robert Bosch Krankenhaus GmbH")] });
    }
    return new Response("", { status: 503 });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const r = await lookupRegistry("Is Robert Bosch GmbH an active registered company?");
  assert.equal(r.lei, "BOSCH", r.reason);
  assert.deepEqual(r.other_candidates!.map((c) => c.lei), ["KH"]);
});

// "Siemens" asked in DE answered not_found on 2026-11-30: the register's "Siemens Aktiengesellschaft" scored
// under the name threshold because the spelled-out legal form counted as a second word of the name.
test("a bare name finds the company its register spells with a long legal form", () => {
  const found = rankRecords("Siemens", [record("F1", "Siemens Stiftung"), record("S1", "Siemens Aktiengesellschaft")] as never);
  assert.deepEqual(found.map((r) => r.id), ["S1"]);
});

test("a stop inside a company's name or address does not end the answer", () => {
  const base = { verdict: "found" as const, confidence: 0.9, not_in_sources: [], sources: [] };
  for (const name of ["NORTHWIND HARBOUR PTE. LTD.", "Kedai Buku Sdn. Bhd.", "PT. Maju Jaya Tbk.", "St. Elsewhere S.p.A. Holding", "A. B. Qvist Eftf. A/S"]) {
    const r = registryIntentFields({ ...base, subject: name, legal_name: name, registered_address: "Blk. 5 Example Rd. 7, Town", reason: `${name} is active, at Blk. 5 Example Rd. 7, Town. GLEIF records no parent for it.` });
    assert.equal(r.answer, `${name} is active, at Blk. 5 Example Rd. 7, Town.`);
  }
  assert.equal(registryIntentFields({ ...base, subject: "Plain GmbH", reason: "Plain GmbH is active. More follows." }).answer, "Plain GmbH is active.");
  assert.equal(leadSentence("Filed by Example Trading Sdn. Bhd. on Monday. More."), "Filed by Example Trading Sdn. Bhd. on Monday.");
  assert.match(askedSentence("Where is it registered?", "X", null, null, "SG", null), /it is incorporated in Singapore \(SG\)/);
});
