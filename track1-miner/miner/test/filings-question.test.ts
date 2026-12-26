import { test } from "node:test";
import assert from "node:assert/strict";
import { asksCyberFilers, asOf, cikGiven, dayRange, formsListed, periodEnded } from "../src/filings-question";
import { cyberHits } from "../src/cyber-filings";
import { filingAsk, monitorFilings } from "../src/filings";

// Questions the network sent to REGULATORY_FILING_MONITOR, 20-26 December 2026. Its own file: the ticker list is cached per process.
const NOW = new Date("2026-12-26T12:00:00Z");
const row = (form: string, filed: string, period: string, items = "", n = 1): [string, string, string, string, string] => [form, filed, period, items, `0000000000-26-${String(n).padStart(6, "0")}`];
const APPLE = [row("8-K", "2026-11-09", "2026-11-05", "5.02", 1), row("10-K", "2026-10-30", "2026-09-26", "", 2), row("8-K", "2026-09-01", "2026-09-01", "8.01", 3), row("10-Q", "2026-07-31", "2026-06-27", "", 4),
  row("8-K", "2026-07-30", "2026-07-30", "2.02,9.01", 5), row("4", "2026-07-15", "2026-07-14", "", 6), row("10-Q", "2026-05-01", "2026-03-28", "", 7)];
const COKE = [row("10-Q", "2026-10-22", "2026-09-25", "", 1), row("10-K", "2026-02-20", "2025-12-31", "", 2), row("10-K", "2025-02-20", "2024-12-31", "", 3)];
const index = (name: string, rows: ReturnType<typeof row>[]) => ({ name, tickers: [], filings: { recent: { form: rows.map((r) => r[0]), filingDate: rows.map((r) => r[1]), acceptanceDateTime: rows.map((r) => `${r[1]}T20:30:00.000Z`),
  accessionNumber: rows.map((r) => r[4]), reportDate: rows.map((r) => r[2]), items: rows.map((r) => r[3]), primaryDocument: rows.map(() => "d.htm") } } });
const HITS = [{ _id: "0001104659-26-135614:iboc-20261202x8k.htm", _source: { display_names: ["INTERNATIONAL BANCSHARES CORP  (IBOC)  (CIK 0000315709)"], ciks: ["0000315709"], file_date: "2026-12-08", adsh: "0001104659-26-135614", items: ["1.05"] } },
  { _id: "0001-26-1:x.htm", _source: { display_names: ["Mentions It Inc.  (CIK 0000000001)"], ciks: ["0000000001"], file_date: "2026-12-09", adsh: "0001-26-1", items: ["8.01"] } }];

const original = globalThis.fetch;
globalThis.fetch = (async (input: string) => {
  const u = String(input);
  if (u.endsWith("company_tickers.json")) return Response.json(Object.fromEntries(Array.from({ length: 1_003 }, (_, i) => [String(i), i === 0 ? { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." }
    : i === 1 ? { cik_str: 21344, ticker: "KO", title: "COCA COLA CO" } : i === 2 ? { cik_str: 1876042, ticker: "CRCL", title: "Circle Internet Group, Inc." } : { cik_str: 9_000_000 + i, ticker: `X${i}`, title: `Filler Holdings ${i}` }])));
  if (u.includes("CIK0000320193.json")) return Response.json(index("Apple Inc.", APPLE));
  if (u.includes("CIK0000021344.json")) return Response.json(index("COCA COLA CO", COKE));
  if (u.includes("CIK0001876042.json")) return Response.json(index("Circle Internet Group, Inc.", [row("8-K", "2026-12-15", "2026-12-15", "8.01")]));
  if (u.includes("CIK0001785695.json")) return Response.json(index("Payward, Inc.", [row("D", "2026-12-10", "", "")]));
  if (u.includes("browse-edgar")) return new Response(/payward/i.test(u) ? '<span class="companyName">Payward, Inc. <acronym title="Central Index Key">CIK</acronym>#: <a href="/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0001785695">' : "");
  if (u.includes("efts.sec.gov")) return Response.json({ hits: { hits: HITS } });
  if (u.includes("companyconcept")) return Response.json({ units: { USD: [] } });
  return new Response("{}", { status: 404 });
}) as typeof globalThis.fetch;
process.on("exit", () => { globalThis.fetch = original; });
const askFor = (q: string, company = "", period = "") => monitorFilings(q, company, "", NOW, period);

test("the parts of a filing question", () => {
  assert.equal(cikGiven("What was the most recent 10-Q Microsoft (CIK 789019) had filed?"), 789019);
  assert.deepEqual(dayRange("between 1 July and 30 September 2026"), { since: "2026-07-01", until: "2026-09-30" });
  assert.deepEqual(dayRange("the first half of 2026 (1 January to 30 June 2026)"), { since: "2026-01-01", until: "2026-06-30" });
  assert.deepEqual(dayRange("8-Ks in H2 2025"), { since: "2025-07-01", until: "2025-12-31" });
  assert.equal(dayRange("2026-02-30 to 2026-03-31"), null);
  assert.equal(periodEnded("its Form 10-K for the fiscal year ended 31 December 2025"), "2025-12-31");
  assert.equal(asOf("as of 24 December 2026"), "2026-12-24");
  assert.deepEqual(formsListed("Which 10-K, 10-Q and 8-K filings has Accenture filed"), ["10-K", "10-Q", "8-K"]);
  assert.deepEqual(formsListed("Did Apple file a 10-Q?"), []);
  assert.equal(asksCyberFilers("Did Intel report a cybersecurity incident in an 8-K?"), false);
  assert.deepEqual([filingAsk("", "NVIDIA Corporation", "", NOW, "10-Q in 2026").form, filingAsk("", "NVIDIA Corporation", "", NOW, "10-Q in 2026").since], ["10-Q", "2026-01-01"]);
});

test("a range of days is counted whole, with its filing dates, and the CIK names the filer", async () => {
  const r = await askFor("Which 8-K current reports did Apple Inc. (Nasdaq: AAPL, CIK 320193) file with the SEC between 1 July and 30 September 2026? List the filing dates.");
  assert.equal(r.filing_count, 2);
  assert.match(r.reason, /^Apple Inc\. has filed 2 8-Ks between 2026-07-01 and 2026-09-30: 2026-09-01, 2026-07-30\. The latest, an 8-K, was filed on 2026-09-01/);
  const latest = await askFor("What was the most recent 10-Q Apple (CIK 320193) had filed on SEC EDGAR as of 24 June 2026? Give the filing date and accession number.");
  assert.equal(latest.filing!.filed, "2026-05-01", "the 10-Q of 31 July came later");
});

test("a filing for a named period end is that filing, not one filed on that day", async () => {
  const k = await askFor("Has The Coca-Cola Company (CIK 0000021344) filed its Form 10-K for the fiscal year ended 31 December 2025 with the SEC? Give the filing date, the accession number and the source.");
  assert.deepEqual([k.verdict, k.filing_count, k.filing!.filed], ["filed", 1, "2026-02-20"]);
  assert.match(k.reason, /^Yes: COCA COLA CO's 10-K for the period ended 2025-12-31 was filed on 2026-02-20/);
  const q = await askFor("When did Apple file its 10-Q for the period ended June 27, 2026?");
  assert.deepEqual([q.filing_count, q.filing!.filed], [1, "2026-07-31"]);
});

test("several forms are counted together, and an item asked beside them does not narrow the count", async () => {
  const r = await askFor("Which 10-K, 10-Q and 8-K filings has Apple filed with the SEC in the last 6 months, and on what dates?");
  assert.equal(r.filing_count, 5);
  assert.match(r.reason, /has made 5 10-K, 10-Q or 8-K filings since 2026-06-26 \(1 10-K, 1 10-Q, 3 8-K\)/);
  const e = await askFor("Which SEC 8-K filings has Apple made in the last 6 months, including any Item 1.05 cybersecurity incident filing?");
  assert.equal(e.filing_count, 3);
  assert.match(e.reason, /none of them reports item 1\.05/);
});

test("which companies disclosed a cybersecurity incident is read from EDGAR's search, kept to item 1.05", async () => {
  assert.deepEqual(cyberHits(HITS).map((x) => [x.company, x.filed]), [["INTERNATIONAL BANCSHARES CORP (IBOC)", "2026-12-08"]]);
  const r = await askFor("Which US public companies recently disclosed a material cybersecurity incident in an SEC 8-K Item 1.05 filing? Give the company, filing date and official SEC link.");
  assert.deepEqual([r.verdict, r.filing_count], ["filed", 1]);
  assert.match(r.reason, /^1 8-K filing reported a material cybersecurity incident under Item 1\.05 between 2026-09-27 and 2026-12-26: INTERNATIONAL BANCSHARES CORP \(IBOC\), filed 2026-12-08, https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/315709\/000110465926135614\/iboc-20261202x8k\.htm/);
});

test("a name that files under another says which filer was read; an exchange not read gets no count", async () => {
  const k = await askFor("", "Kraken (Payward, Inc.)", "last 30 days");
  assert.match(k.reason, /^Kraken \(Payward, Inc\.\) files as Payward, Inc\. /);
  assert.equal(k.filing_count, 1);
  const c = await askFor("", "Circle Internet Financial, LLC", "last 30 days");
  assert.match(c.reason, /^No registrant is named Circle Internet Financial, LLC; Circle Internet Group, Inc\. is the only listed one whose name begins the same, and its filings are counted: \S/);
  const a = await askFor("", "Coles Group (ASX:COL) ASX announcements", "2026-12-01 to 2026-12-24");
  assert.deepEqual([a.verdict, a.filing_count, a.error], ["unknown", null, "register_not_covered"]);
});
