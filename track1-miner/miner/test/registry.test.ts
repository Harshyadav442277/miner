import { test } from "node:test";
import assert from "node:assert/strict";
import { askedSentence, inJurisdiction, lookupRegistry, rankRecords, registrySubject } from "../src/registry";

test("the company, company number, LEI and country are read from the question", () => {
  assert.deepEqual(registrySubject("What is the incorporation status and registered agent for UK company number 12345678?"),
    { name: "", lei: null, number: "12345678", country: "GB" });
  assert.equal(registrySubject("Is Barclays Bank PLC still registered?").name, "Barclays Bank PLC");
  assert.equal(registrySubject("What is Tesla Inc's registered address and state of incorporation?").name, "Tesla Inc");
  assert.equal(registrySubject("Who are the directors of Revolut Ltd in the UK?").name, "Revolut Ltd");
  assert.equal(registrySubject("Look up the LEI 5493001KJTIIGC8Y1R12").lei, "5493001KJTIIGC8Y1R12");
  assert.equal(registrySubject("anything", "Tesla, Inc.").name, "Tesla, Inc.");
});

const record = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  attributes: {
    lei: id,
    entity: {
      legalName: { name }, legalAddress: { addressLines: ["C/O C T Corporation System", "1999 Bryan Street"], city: "Dallas", region: "US-TX", country: "US" },
      registeredAt: { id: "RA000999" }, registeredAs: "0805587591", jurisdiction: "US-TX", category: "GENERAL",
      legalForm: { id: "8888", other: "For-Profit Corporation" }, status: "ACTIVE", creationDate: "2024-06-14T00:00:00Z", ...extra,
    },
    registration: { status: "ISSUED" },
  },
});

test("shared registration numbers require disambiguation and conflicting identifiers never establish status", async t => {
  const orig = globalThis.fetch;
  t.after(() => { globalThis.fetch = orig; });
  globalThis.fetch = async () => Response.json({ data: [record("A", "First"), record("B", "Second")] });
  const ambiguous = await lookupRegistry("", "", "0805587591");
  assert.equal(ambiguous.error, "ambiguous_company_number");
  assert.equal(ambiguous.entity_status, undefined);
  assert.equal(ambiguous.other_candidates?.length, 2);
  const wrong = await lookupRegistry("", "", "99999999");
  assert.equal(wrong.error, "identifier_conflict");
});

test("a live general company outranks a fund or a lapsed record of the same name", () => {
  const ranked = rankRecords("Tesla Inc", [
    record("FUND", "TESLA", { category: "FUND" }),
    record("REAL", "TESLA, INC."),
    record("OTHER", "Tesla Engineering Inc"),
  ] as never);
  assert.equal(ranked[0]!.id, "REAL");
  assert.ok(!ranked.some((r) => r.id === "OTHER"), "a different company name is not a candidate");
});

test("a register record answers status, number, register, agent and states what the sources lack", async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    if (u.includes("registration-authorities")) return Response.json({ data: { attributes: { internationalOrganizationName: "Texas Secretary of State" } } });
    if (u.includes("direct-parent") || u.includes("ultimate-parent")) return new Response("", { status: 404 });
    if (u.includes("lei-records")) return Response.json({ data: [record("54930043XZGB27CTOV49", "TESLA, INC.")] });
    return new Response("", { status: 503 }); // EDGAR down: the GLEIF record still answers
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const r = await lookupRegistry("What is the incorporation status and registered agent for Tesla, Inc.?");
  assert.equal(r.verdict, "found");
  assert.equal(r.company_number, "0805587591");
  assert.equal(r.register, "Texas Secretary of State");
  assert.equal(r.registered_agent, "C/O C T Corporation System");
  // The agent was asked for, so it comes first; the status sentence follows.
  assert.match(r.reason, /^TESLA, INC\. is active, and its registered agent is C T Corporation System\. TESLA, INC\. is active, registered with Texas Secretary of State under company number 0805587591 in US-TX, incorporated 2024-06-14\./);
  assert.match(r.reason, /Directors and beneficial owners are not in these sources\.$/);
});

test("no record is not found, and an outage is unknown", async (t) => {
  const original = globalThis.fetch;
  let down = false;
  globalThis.fetch = (async () => down ? new Response("", { status: 503 }) : Response.json({ data: [] })) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const none = await lookupRegistry("Is Zzyzx Widgets Ltd registered in the UK?");
  assert.equal(none.verdict, "not_found");
  assert.match(none.reason, /not proof that no such company exists/);
  down = true;
  const out = await lookupRegistry("Is Zzyzx Widgets Ltd registered in the UK?");
  assert.equal(out.verdict, "unknown");
  assert.equal(out.error, "upstream_unavailable");
});

// G210, 2026-10-25: "Is Nvidia Corporation an active registered company?" searched "Nvidia Corporation an".
test("an article or 'still' before the status word is not part of the name", () => {
  assert.equal(registrySubject("Is Nvidia Corporation an active registered company?").name, "Nvidia Corporation");
  assert.equal(registrySubject("Is Shell plc a registered company?").name, "Shell plc");
  assert.equal(registrySubject("Is Barclays Bank PLC still registered?").name, "Barclays Bank PLC");
});

test("a question for the address or state of incorporation gets them first", () => {
  const addr = "C/O C T Corporation System, 1999 Bryan Street, Suite 900, Dallas, US-TX, 75201, US";
  assert.equal(
    askedSentence("What is Tesla Inc's registered address and state of incorporation?", "TESLA, INC.", addr, "C/O C T Corporation System", "US-TX", "TX"),
    "For TESLA, INC., its registered address is " + addr + " and it is incorporated in Texas (TX). ",
  );
  assert.equal(askedSentence("Is Tesla active?", "TESLA, INC.", addr, null, "US-TX", "TX"), "");
  assert.equal(askedSentence("Where is Tesla headquartered, and what is its address?", "TESLA, INC.", addr, null, "US-TX", "TX"), "");
  assert.match(askedSentence("Who is Acme's registered agent?", "ACME", addr, "C/O C T Corporation System", "US-DE", null), /registered agent is C T Corporation System/);
  assert.match(askedSentence("Where is Siemens incorporated?", "SIEMENS AG", null, null, "DE", null), /incorporated in Germany \(DE\)/);
  // A routed buyer asked for the register number and was given the address (2026-12-09 feed).
  assert.equal(
    askedSentence("Is Siemens AG a registered company in Germany? Give me its commercial register number.", "Siemens Aktiengesellschaft",
      "Werner-von-Siemens-Str. 1, München, DE-BY, 80333, DE", null, "DE", null, "HRB 6684", "Local Court München"),
    "For Siemens Aktiengesellschaft, its company number is HRB 6684 at Local Court München. ");
  assert.equal(askedSentence("What is the company number?", "X LTD", null, null, "GB", null, null, null), "");
});

test("the jurisdiction asked is enforced on the record: a country by address or jurisdiction, a subdivision exactly", () => {
  const rec = (jurisdiction: string | null, country: string) => ({ attributes: { entity: { jurisdiction, legalAddress: { country } } } }) as unknown as Parameters<typeof inJurisdiction>[0];
  assert.equal(inJurisdiction(rec("US-CA", "US"), "US-DE"), false, "Apple Inc. is a California corporation");
  assert.equal(inJurisdiction(rec("US-CA", "US"), "US-CA"), true);
  assert.equal(inJurisdiction(rec("US-CA", "US"), "US"), true);
  assert.equal(inJurisdiction(rec(null, "LU"), "LU"), true);
  assert.equal(inJurisdiction(rec("GB", "GB"), "SE"), false);
});

test("with GLEIF silent, the SEC-only answer is held to the jurisdiction asked (preview, 2026-11-22)", async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    if (u.includes("company_tickers.json")) return Response.json(Object.fromEntries([[0, { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." }], ...Array.from({ length: 1200 }, (_, i) => [i + 1, { cik_str: 9_000_000 + i, ticker: `ZZ${i}`, title: `Filler Holdings ${i} Corp` }])]));
    if (u.includes("submissions/CIK0000320193")) return Response.json({ cik: "320193", name: "Apple Inc.", stateOfIncorporation: "CA", stateOfIncorporationDescription: "CA",
      addresses: { business: { street1: "ONE APPLE PARK WAY", city: "CUPERTINO", stateOrCountry: "CA", zipCode: "95014" } }, formerNames: [], tickers: ["AAPL"], filings: { recent: { form: [], filingDate: [], accessionNumber: [], primaryDocument: [], items: [] } } });
    return new Response("", { status: 503 }); // GLEIF down
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const de = await lookupRegistry("", "Apple Inc.", "", "US-DE");
  assert.equal(de.verdict, "not_found");
  assert.match(de.reason, /incorporated in US-CA/);
  const ca = await lookupRegistry("", "Apple Inc.", "", "US-CA");
  assert.equal(ca.verdict, "found");
});

test("a headquarters question is answered with the headquarters", () => {
  assert.equal(askedSentence("Where is Siemens AG headquartered?", "Siemens Aktiengesellschaft", "A", null, "DE", null, null, null, null, "Werner-von-Siemens-Str. 1, München"),
    "For Siemens Aktiengesellschaft, its headquarters address is Werner-von-Siemens-Str. 1, München. ");
});
