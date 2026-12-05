import { test } from "node:test";
import assert from "node:assert/strict";
import { filingAsk, monitorFilings } from "../src/filings";
import { parseFilerSearch } from "../src/edgar";

// Its own file: resolveCik caches the ticker list per process. 2026-12-05 audit (G423): Siemens AG (EDGAR CIK 940418) was
// "not found" because only ticker-listed filers resolved; "What was Microsoft total revenue in fiscal 2024?" named no
// issuer; "Apple 10-K for fiscal 2022" read "fiscal 2022" as the company; a fiscal year was answered as "latest".

const LIST = `<tr><td valign="top" scope="row"><a href="/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0000940418&amp;owner=include&amp;count=40&amp;hidefilings=0">0000940418</a></td>
<td scope="row">SIEMENS AG<br /><acronym title="Standard Industrial Code">SIC</acronym>: <a href="x">8880</a> - AMERICAN DEPOSITARY RECEIPTS</td><td scope="row">  </td></tr>
<tr class="evenRow"><td valign="top" scope="row"><a href="/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0001135644&amp;owner=include&amp;count=40&amp;hidefilings=0">0001135644</a></td>
<td scope="row">SIEMENS AKTIENGESELLSCHAFT</td><td scope="row">2M</td></tr>`;
const ONE = `<span class="companyName">SIEMENS AG <acronym title="Central Index Key">CIK</acronym>#: <a href="/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0000940418&amp;owner=include&amp;count=40">0000940418 (see all company filings)</a></span>`;

test("EDGAR company search pages are read as a list or as the one filer", () => {
  assert.deepEqual(parseFilerSearch(LIST), [{ cik: 940418, title: "SIEMENS AG" }, { cik: 1135644, title: "SIEMENS AKTIENGESELLSCHAFT" }]);
  assert.deepEqual(parseFilerSearch(ONE), [{ cik: 940418, title: "SIEMENS AG" }]);
  assert.deepEqual(parseFilerSearch("<p>No matching companies.</p>"), []);
});

test("a period after the form is not the issuer, and a figure question names its issuer and year", () => {
  const now = new Date("2026-12-05T00:00:00Z");
  const a = filingAsk("Apple 10-K for fiscal 2022", "", "", now);
  assert.deepEqual([a.company, a.form, a.fiscal_year, a.latest], ["Apple", "10-K", 2022, false]);
  const m = filingAsk("What was Microsoft total revenue in fiscal 2024?", "", "", now);
  assert.deepEqual([m.company, m.fiscal_year, m.annual, m.latest], ["Microsoft", 2024, true, false]);
  const c = filingAsk("What was Microsoft's total revenue in 2024?", "", "", now);
  assert.deepEqual([c.company, c.fiscal_year, c.annual, c.since], ["Microsoft", 2024, true, null], "a calendar year with a figure asked is the fiscal year, not a filing window");
  const n = filingAsk("How many 8-K filings did Apple make in 2024?", "", "", now);
  assert.deepEqual([n.company, n.fiscal_year, n.since, n.until], ["Apple", undefined, "2024-01-01", "2024-12-31"]);
});

function fakeFetch(): typeof globalThis.fetch {
  const sub = (name: string, rows: string[][]) => ({ name, tickers: [], filings: { recent: {
    form: rows.map((r) => r[0]), filingDate: rows.map((r) => r[1]), acceptanceDateTime: rows.map((r) => `${r[1]}T12:00:00.000Z`),
    accessionNumber: rows.map((_, i) => `0001-26-00000${i}`), reportDate: rows.map((r) => r[2]), items: rows.map(() => ""), primaryDocument: rows.map((_, i) => `d${i}.htm`) },
  files: [] } });
  return (async (url: string) => {
    const u = String(url);
    if (u.endsWith("company_tickers.json")) {
      return Response.json(Object.fromEntries(Array.from({ length: 1_001 }, (_, i) => [String(i), i === 0
        ? { cik_str: 789019, ticker: "MSFT", title: "MICROSOFT CORP" } : { cik_str: 9_000_000 + i, ticker: `X${i}`, title: `Filler Holdings ${i}` }])));
    }
    if (u.includes("browse-edgar")) return new Response(LIST, { status: 200 });
    if (u.includes("CIK0000940418")) return Response.json(sub("SIEMENS AG", [["13F-HR", "2026-11-10", "2026-09-30"], ["4", "2026-05-01", ""]]));
    if (u.includes("CIK0001135644")) return Response.json(sub("SIEMENS AKTIENGESELLSCHAFT", [["15F-12B", "2017-03-08", ""], ["20-F", "2016-11-25", "2016-09-30"]]));
    if (u.includes("CIK0000789019.json")) return Response.json(sub("MICROSOFT CORP", [["10-Q", "2026-10-29", "2026-09-30"], ["10-K", "2024-07-30", "2024-06-30"], ["10-K", "2023-07-27", "2023-06-30"]]));
    return Response.json({ units: { USD: [] } });
  }) as typeof globalThis.fetch;
}

test("a filer with no ticker resolves through EDGAR's company search and the registrant that filed the form wins", async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = fakeFetch();
  t.after(() => { globalThis.fetch = original; });
  const r = await monitorFilings("Siemens AG latest 20-F", "", "", new Date("2026-12-05T00:00:00Z"));
  assert.equal(r.verdict, "filed");
  assert.equal(r.cik, 1_135_644, "SIEMENS AKTIENGESELLSCHAFT filed the 20-F; SIEMENS AG (940418) files 13Fs");
  const k = await monitorFilings("Siemens AG latest 10-K", "", "", new Date("2026-12-05T00:00:00Z"));
  assert.equal(k.verdict, "not_filed", "neither registrant filed a 10-K: a finding, not 'not found'");
});

test("a fiscal year asked for is answered as that year, not as the latest filing", async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = fakeFetch();
  t.after(() => { globalThis.fetch = original; });
  const r = await monitorFilings("What was Microsoft total revenue in fiscal 2024?", "", "", new Date("2026-12-05T00:00:00Z"));
  assert.equal(r.verdict, "filed");
  assert.equal(r.filing?.period, "2024-06-30", "the annual report for fiscal 2024, not the September 2026 10-Q");
  assert.match(r.reason, /annual report for fiscal 2024 is a 10-K, filed on 2024-07-30/);
  assert.doesNotMatch(r.reason, /latest|since null/);
});

test("revenue questions in other phrasings name the issuer and the year (review, 2026-12-05)", () => {
  const now = new Date("2026-12-05T00:00:00Z");
  for (const q of ["What was the revenue of Apple in fiscal 2023?", "How much revenue did Apple report in fiscal 2023?", "What was Apple's net income in 2023?"]) {
    const a = filingAsk(q, "", "", now);
    assert.deepEqual([a.company, a.fiscal_year, a.annual], ["Apple", 2023, true], q);
  }
});
