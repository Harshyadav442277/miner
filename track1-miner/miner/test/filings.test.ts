import { test } from "node:test";
import assert from "node:assert/strict";
import { figuresFor, filingAsk, isForm, monitorFilings, usdFacts } from "../src/filings";

const NOW = new Date("2026-10-14T00:00:00Z");

test("the issuer, form and window are read from the question", () => {
  assert.deepEqual(filingAsk("Has Tesla filed its latest 10-Q on SEC EDGAR, on what date was it accepted?", "", "", NOW),
    { company: "Tesla", form: "10-Q", since: null, latest: true });
  assert.deepEqual(filingAsk("Did Apple file an 8-K in the last 30 days?", "", "", NOW),
    { company: "Apple", form: "8-K", since: "2026-09-14", latest: false });
  assert.equal(filingAsk("Has NVIDIA filed its annual report?", "", "", NOW).form, "10-K");
  assert.equal(filingAsk("What is Microsoft's most recent filing?", "", "", NOW).company, "Microsoft");
  assert.equal(filingAsk("anything", "AAPL", "10-k/a", NOW).form, "10-K/A");
});

// G257: the request builder may send only `query`. These answered "No issuer was named" on production
// (`3c5e8ff`, 2026-11-05) unless `company` was passed.
test("count questions name the issuer without a company param", () => {
  const ask = (q: string, period = "") => filingAsk(q, "", "", NOW, period);
  assert.deepEqual(ask("How many filings did Apple make in the last 12 months?"),
    { company: "Apple", form: null, since: "2025-10-14", latest: false });
  assert.deepEqual(ask("Microsoft 8-K filings in the last 6 months"),
    { company: "Microsoft", form: "8-K", since: "2026-04-14", latest: false });
  assert.equal(ask("How many SEC filings has Johnson & Johnson made since 2026-01-01?").company, "Johnson & Johnson");
  assert.deepEqual(ask("How many filings were made by Nvidia over the past year?"),
    { company: "Nvidia", form: null, since: "2025-10-14", latest: false });
  assert.deepEqual(ask("Number of regulatory filings for Apple Inc. (AAPL) during the last 3 months"),
    { company: "Apple Inc.", form: null, since: "2026-07-14", latest: false });
  assert.deepEqual(ask("List Tesla 10-Q filings in the past two quarters"),
    { company: "Tesla", form: "10-Q", since: "2026-04-14", latest: false });
  assert.equal(ask("How many Tesla filings were there in the last 12 months?").company, "Tesla");
  assert.equal(ask("Recent 8-K filings?").company, "", "a sentence's first word is not an issuer");
});

test("the window: the intent's period wins, and a comparison is not a window", () => {
  const ask = (q: string, period = "") => filingAsk(q, "", "", NOW, period);
  assert.equal(ask("How many filings did Apple make?", "last 12 months").since, "2025-10-14");
  assert.equal(ask("How many filings did Apple make?", "the past year").since, "2025-10-14");
  assert.equal(ask("Did Apple file an 8-K in the last 30 days?", "last 6 months").since, "2026-04-14");
  assert.equal(ask("Did Apple file an 8-K in the last 30 days?", "FY2025").since, "2026-09-14", "an unread period falls back to the question");
  const latest = ask("Has Tesla filed its latest 10-Q, and how did margins compare with the last quarter?");
  assert.equal(latest.since, null);
  assert.equal(latest.latest, true);
});

// Tesla's GrossProfit facts as tagged in its Q2 2026 10-Q (accession 0001628280-26-049270, read 2026-10-14).
const ACC = "0001628280-26-049270";
const fact = (start: string, end: string, val: number, accn = ACC) => ({ start, end, val, accn });
const TESLA = {
  Revenues: [fact("2026-01-01", "2026-06-30", 50_000_000_000), fact("2026-04-01", "2026-06-30", 28_240_000_000), fact("2025-04-01", "2025-06-30", 22_500_000_000)],
  GrossProfit: [fact("2026-01-01", "2026-06-30", 9_471_000_000), fact("2026-04-01", "2026-06-30", 4_751_000_000), fact("2025-04-01", "2025-06-30", 3_878_000_000),
    fact("2026-04-01", "2026-06-30", 1, "0000000000-00-000000")],
  NetIncomeLoss: [fact("2026-04-01", "2026-06-30", 1_110_000_000)],
};

test("the filing's own quarter is picked over its year-to-date figure and other filings' facts", () => {
  const r = figuresFor(TESLA, ACC, "2026-06-30")!;
  assert.equal(r.current.period_start, "2026-04-01");
  assert.equal(r.current.revenue, 28_240_000_000);
  assert.equal(r.current.gross_margin_pct, 16.8);
  assert.equal(r.current.net_income, 1_110_000_000);
  assert.equal(r.prior!.gross_margin_pct, 17.2);
});

test("a 52/53-week year still finds the year-earlier comparison", () => {
  const nv = {
    Revenues: [fact("2025-01-27", "2026-01-25", 215_940_000_000, "N"), fact("2024-01-29", "2025-01-26", 130_500_000_000, "N")],
    GrossProfit: [fact("2025-01-27", "2026-01-25", 153_530_000_000, "N"), fact("2024-01-29", "2025-01-26", 97_860_000_000, "N")],
  };
  const r = figuresFor(nv, "N", "2026-01-25")!;
  assert.equal(r.current.gross_margin_pct, 71.1);
  assert.equal(r.prior!.period_end, "2025-01-26");
});

test("a filed 10-Q answers its date, acceptance time, accession, link and margin from the filing", async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    if (u.endsWith("company_tickers.json")) {
      return Response.json(Object.fromEntries(Array.from({ length: 1_001 }, (_, i) => [String(i), i === 0
        ? { cik_str: 1318605, ticker: "TSLA", title: "Tesla, Inc." } : { cik_str: 9_000_000 + i, ticker: `X${i}`, title: `Filler Holdings ${i}` }])));
    }
    if (u.includes("/submissions/")) {
      return Response.json({ name: "Tesla, Inc.", tickers: ["TSLA"], filings: { recent: {
        form: ["4", "8-K", "10-Q"], filingDate: ["2026-10-10", "2026-10-02", "2026-07-23"],
        acceptanceDateTime: ["2026-10-10T20:01:00.000Z", "2026-10-02T13:04:26.000Z", "2026-07-23T01:02:31.000Z"],
        accessionNumber: ["0001104659-26-090001", "0001628280-26-064366", ACC], reportDate: ["2026-10-08", "2026-10-02", "2026-06-30"],
        items: ["", "2.02,9.01", ""], primaryDocument: ["xslF345X05/form4.xml", "tsla-20261002.htm", "tsla-20260630.htm"],
      } } });
    }
    const tag = u.match(/us-gaap\/(\w+)\.json/)?.[1] ?? "";
    return Response.json({ units: { USD: (TESLA as Record<string, unknown>)[tag] ?? [] } });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });

  const r = await monitorFilings("Has Tesla filed its latest 10-Q on SEC EDGAR, on what date was it accepted, and what did it disclose about margins?", "", "", NOW);
  assert.equal(r.verdict, "filed");
  assert.equal(r.filing!.accession, ACC);
  assert.match(r.reason, /^Yes: Tesla, Inc\.'s latest 10-Q was filed on 2026-07-23 and accepted by EDGAR at 01:02 UTC, for the period ended 2026-06-30/);
  assert.match(r.reason, /a gross margin of 16\.8% against 17\.2% a year earlier/);
  assert.match(r.reason, /tsla-20260630\.htm/);

  // Production, 2026-12-25: the figures came third, after the filing record.
  const asked = await monitorFilings("What did Tesla report in its latest 10-Q?", "", "", NOW);
  assert.match(asked.reason, /^Tesla, Inc\. reported revenue of \$28\.24 billion and net income of \$1\.11 billion for 2026-04-01 to 2026-06-30, in its 10-Q filed on 2026-07-23\. /);
  const what = await monitorFilings("What did Tesla disclose in its latest 8-K?", "", "", NOW);
  assert.match(what.reason, /^Tesla, Inc\.'s 8-K filed on 2026-10-02 reports Results of Operations and Financial Condition \(item 2\.02\)/);

  const eightK = await monitorFilings("Did Tesla file an 8-K in the last 30 days?", "", "", NOW);
  assert.equal(eightK.verdict, "filed");
  assert.match(eightK.reason, /^Yes: Tesla, Inc\. has filed an 8-K since 2026-09-14/);
  assert.match(eightK.reason, /item 2\.02 \(Results of Operations and Financial Condition\)/);
  assert.equal(eightK.filing_count, 1);
  assert.equal(eightK.entity, "Tesla, Inc.");

  // G263: every form counts, insider Form 4s included; the answer's own filing is still the latest material one.
  const year = await monitorFilings("How many filings did Tesla make in the last 12 months?", "Tesla", "", NOW);
  assert.equal(year.filing_count, 3);
  assert.deepEqual(year.filings, ["Form 4 filed 2026-10-10 for the period ended 2026-10-08",
    "8-K filed 2026-10-02, event dated 2026-10-02, items 2.02, 9.01", "10-Q filed 2026-07-23 for the period ended 2026-06-30"]);
  assert.match(year.reason, /^Tesla, Inc\. has made 3 EDGAR filings since 2025-10-14, 2 of them material \(10-K, 10-Q, 8-K and the like\); the latest material one, an 8-K, was filed on 2026-10-02/);
  assert.equal(year.filing!.form, "8-K");

  const none = await monitorFilings("Has Tesla filed a 10-K since 2026-09-01?", "", "", NOW);
  assert.equal(none.verdict, "not_filed");
  assert.equal(none.filing_count, 0, "a named form counts that form only");

  const quiet = await monitorFilings("Did Tesla file anything since 2026-10-05?", "", "", NOW);
  assert.equal(quiet.verdict, "not_filed", "a Form 4 alone is not a material filing");
  assert.equal(quiet.filing_count, 1);
  assert.match(quiet.reason, /it made 1 other EDGAR filing in that window, the latest a Form 4 on 2026-10-10/);
});

// G210, 2026-10-25: SEC answered Coca-Cola's Revenues concept with "USD": {} and the
// route crashed, reporting the provider as down.
test("a concept whose USD facts are not a list has no facts, rather than crashing", () => {
  assert.deepEqual(usdFacts({ units: { USD: {} } }), []);
  assert.deepEqual(usdFacts({ units: {} }), []);
  assert.deepEqual(usdFacts(null), []);
  const facts = [{ end: "2025-12-31", val: 1, accn: "a" }];
  assert.deepEqual(usdFacts({ units: { USD: facts } }), facts);
});

test("an explicit date range or a named month is a counted window, both ends inclusive (Codex review, 2026-11-22)", () => {
  const now = new Date("2026-11-22T00:00:00Z");
  const a = filingAsk("", "Apple Inc.", "", now, "2026-08-01 to 2026-08-31");
  assert.deepEqual([a.since, a.until], ["2026-08-01", "2026-08-31"]);
  assert.deepEqual([filingAsk("", "Apple Inc.", "", now, "2026-08-31 to 2026-08-01").since, filingAsk("", "Apple Inc.", "", now, "2026-08-31 to 2026-08-01").until], ["2026-08-01", "2026-08-31"]);
  const m = filingAsk("", "Apple Inc.", "", now, "August 2026");
  assert.deepEqual([m.since, m.until], ["2026-08-01", "2026-08-31"]);
  assert.equal(filingAsk("", "Apple Inc.", "", now, "2026-02-30 to 2026-03-31").until, undefined, "an impossible date is not a window");
  assert.deepEqual([filingAsk("", "Apple Inc.", "", now, "Q3 2026").since, filingAsk("", "Apple Inc.", "", now, "Q3 2026").until], ["2026-07-01", "2026-09-30"]);
});

test("a CIK and Form D are read as given; a D/A counts as a Form D (2026-12-03 audit, network question)", async (t) => {
  const ask = filingAsk("", "CIK 0002013810 form D", "", NOW, "last 12 months");
  assert.equal(ask.company, "CIK 0002013810");
  assert.equal(ask.form, "D");
  assert.equal(filingAsk("", "Form Energy", "", NOW).company, "Form Energy", "a name that starts with Form is kept");
  assert.equal(filingAsk("", "Acme Fund LP", "D", NOW).form, "D");
  assert.equal(isForm("D/A", "D"), true);
  assert.equal(isForm("10-K/A", "10-K"), false, "other forms stay exact");
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    if (u.endsWith("company_tickers.json")) {
      return Response.json(Object.fromEntries(Array.from({ length: 1_001 }, (_, i) => [String(i), { cik_str: 9_000_000 + i, ticker: `X${i}`, title: `Filler Holdings ${i}` }])));
    }
    if (u.includes("/submissions/CIK0002013810")) {
      return Response.json({ name: "BlackRock USD Institutional Digital Liquidity Fund Ltd.", tickers: [], filings: { recent: {
        form: ["D/A", "D"], filingDate: ["2026-07-27", "2024-04-01"], acceptanceDateTime: ["2026-07-27T16:00:00.000Z", "2024-04-01T16:00:00.000Z"],
        accessionNumber: ["0002013810-26-000001", "0002013810-24-000001"], reportDate: ["", ""], items: ["", ""], primaryDocument: ["primary_doc.xml", "primary_doc.xml"],
      } } });
    }
    return new Response("not found", { status: 404 });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const r = await monitorFilings("", "CIK 0002013810 form D", "", NOW, "last 12 months");
  assert.equal(r.entity, "BlackRock USD Institutional Digital Liquidity Fund Ltd.");
  assert.equal(r.filing_count, 1);
});

test("a register's company number is not searched as a filer name (2026-12-09 feed)", async () => {
  const r = await monitorFilings("Establish the exact legal entity behind Helio from authoritative filings.", "Companies House:09039178", "", new Date("2026-12-09T00:00:00Z"));
  assert.equal(r.error, "register_number_not_name");
  assert.match(r.reason, /^Companies House:09039178 is a Companies House company number, not a company name\./);
});
