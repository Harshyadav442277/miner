import assert from "node:assert/strict";
import { test } from "node:test";
import { filingAsk, isForm, monitorFilings } from "../src/filings";

const now = new Date("2026-12-25T00:00:00Z");

test("Form 4 is a form, and a possessive-free latest 10-K names its issuer", () => {
  const a = filingAsk("Did JPMorgan file a Form 4 in the last 7 days?", "", "", now);
  assert.deepEqual([a.company, a.form, a.since], ["JPMorgan", "4", "2026-12-18"]);
  assert.equal(isForm("4/A", "4"), true);
  const m = filingAsk("What is Meta Platforms most recent 10-K and when was it accepted?", "", "", now);
  assert.deepEqual([m.company, m.form], ["Meta Platforms", "10-K"]);
});

test("a registrant known by its everyday name is read from EDGAR, and a company that is none has no filings", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    if (u.includes("company_tickers.json")) return Response.json(Object.fromEntries(Array.from({ length: 1_001 }, (_, i) => [String(i), i === 0
      ? { cik_str: 19617, ticker: "JPM", title: "JPMORGAN CHASE & CO" } : { cik_str: 9_000_000 + i, ticker: `X${i}`, title: `Filler Holdings ${i}` }])));
    if (u.includes("/submissions/")) return Response.json({ name: "JPMORGAN CHASE & CO", tickers: ["JPM"], filings: { recent: {
      form: ["424B2", "4"], filingDate: ["2026-12-22", "2026-11-13"], acceptanceDateTime: ["", ""], accessionNumber: ["a-1", "a-2"],
      reportDate: ["", "2026-11-11"], items: ["", ""], primaryDocument: ["a.htm", "b.htm"] } } });
    if (u.includes("browse-edgar")) return new Response("<p>No matching companies.</p>");
    if (u.includes("federalregister.gov")) return Response.json({ count: 5, results: [] });
    if (u.includes("api.gleif.org")) return Response.json({ data: [{ id: "x", attributes: { entity: { legalName: { name: "OAI International, Inc." },
      otherNames: [{ name: "OPENAI, L.L.C." }], status: "ACTIVE" }, registration: { status: "ISSUED" } } }] });
    return new Response("", { status: 404 });
  }) as typeof globalThis.fetch;
  const jpm = await monitorFilings("Did JPMorgan file a Form 4 in the last 7 days?", "", "", now);
  assert.equal(jpm.verdict, "not_filed");
  assert.equal(jpm.filing_count, 0);
  assert.match(jpm.reason, /^No: JPMORGAN CHASE & CO has filed no Form 4 since 2026-12-18/);
  const ai = await monitorFilings("", "OpenAI", "", now, "2026");
  assert.equal(ai.verdict, "not_found");
  assert.equal(ai.filing_count, 0, "EDGAR was read and holds none of its filings");
  assert.match(ai.reason, /not its filings/);
});

test("announcements on another exchange are said to be uncovered, not a question with no company", async () => {
  const { monitorFilings } = await import("../src/filings");
  const r = await monitorFilings("Woolworths ASX announcements December 2026");
  assert.equal(r.error, "register_not_covered");
  assert.match(r.reason, /ASX disclosures are not covered/);
});
