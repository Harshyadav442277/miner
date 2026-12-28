import { test } from "node:test";
import assert from "node:assert/strict";
import { filerTokens, listedAlike, listedFilers, type TickerRow } from "../src/filer-names";
import { resolveCiks } from "../src/edgar";
import { filingAsk, monitorFilings } from "../src/filings";

// Titles, tickers and order as in SEC's company_tickers.json on 2026-12-28; the number is the row's place in that file.
// "Costco" was answered from COSTCO CO INC, silent since 1999, "Verizon" from Veritone and "Lowes" from Loews.
const REAL: Array<[number, number, string, string]> = [
  [0, 320193, "AAPL", "Apple Inc."], [13, 19617, "JPM", "JPMORGAN CHASE & CO"], [19, 937966, "ASML", "ASML HOLDING NV"], [23, 909832, "COST", "COSTCO WHOLESALE CORP /NEW"],
  [49, 1094517, "TM", "TOYOTA MOTOR CORP/"], [57, 1744489, "DIS", "Walt Disney Co"], [64, 732712, "VZ", "VERIZON COMMUNICATIONS INC"], [68, 63908, "MCD", "MCDONALDS CORP"],
  [75, 831001, "C", "CITIGROUP INC"], [89, 316709, "SCHW", "SCHWAB CHARLES CORP"], [135, 60667, "LOW", "LOWES COMPANIES INC"], [136, 2, "SMERY", "Siemens Energy AG/ADR"],
  [155, 1048286, "MAR", "MARRIOTT INTERNATIONAL INC /MD/"], [169, 1868275, "CEG", "Constellation Energy Corp"], [300, 60086, "L", "LOEWS CORP"], [308, 3, "SMMNY", "Siemens Healthineers AG/ADR"],
  [328, 37996, "F", "FORD MOTOR CO"], [355, 1633917, "PYPL", "PayPal Holdings, Inc."], [430, 4, "TYHOY", "Toyota Tsusho Corporation/ADR"], [509, 47217, "HPQ", "HP INC"],
  [589, 16918, "STZ", "CONSTELLATION BRANDS, INC."], [700, 2080845, "PAYP", "PayPay Corp"], [1100, 46765, "HP", "Helmerich & Payne, Inc."], [1496, 794367, "M", "Macy's, Inc."],
  [1560, 1524358, "VAC", "MARRIOTT VACATIONS WORLDWIDE Corp"], [1600, 1920406, "ASST", "Strive, Inc."], [3000, 1615165, "VERI", "Veritone, Inc."], [3717, 1318484, "CTRN", "Citi Trends Inc"],
  [3900, 62234, "MCS", "MARCUS CORP"], [4784, 1629210, "PZG", "Paramount Gold Nevada Corp."],
];
const rows: TickerRow[] = Array.from({ length: 5_000 }, (_, i) => ({ cik: 9_000_000 + i, ticker: `ZZ${i}`, title: `Filler${i} Corp`, tokens: [`filler${i}`] }));
for (const [at, cik, ticker, title] of REAL) rows[at] = { cik, ticker, title, tokens: filerTokens(title) };
const pick = (name: string): string[] => listedFilers(rows, name, true).map((f) => f.title);

test("a household name is the listed company whose title it begins or stands in", () => {
  for (const [name, title] of [["Costco", "COSTCO WHOLESALE CORP /NEW"], ["Verizon", "VERIZON COMMUNICATIONS INC"], ["Lowes", "LOWES COMPANIES INC"], ["Lowe's", "LOWES COMPANIES INC"],
    ["Marriott", "MARRIOTT INTERNATIONAL INC /MD/"], ["Disney", "Walt Disney Co"], ["Macys", "Macy's, Inc."], ["Macy", "Macy's, Inc."], ["Ford", "FORD MOTOR CO"], ["McDonald's", "MCDONALDS CORP"],
    ["McDonald", "MCDONALDS CORP"], ["Toyota", "TOYOTA MOTOR CORP/"], ["PayPal", "PayPal Holdings, Inc."], ["Charles Schwab", "SCHWAB CHARLES CORP"], ["Citi", "CITIGROUP INC"], ["Costco Inc", "COSTCO WHOLESALE CORP /NEW"]] as const) {
    assert.deepEqual(pick(name), [title], name);
  }
});

test("a lookalike, a small namesake or one of several is never taken", () => {
  // Stripe and Mars are private; Paramount Gold is not Paramount; Constellation and Siemens AG could be either of two.
  for (const name of ["Stripe", "Mars", "Paramount", "Constellation", "Siemens AG", "Veriton", "Holdings", "International"]) assert.deepEqual(pick(name), [], name);
  assert.deepEqual(listedAlike(rows, "Constellation").map((f) => f.cik), [1868275, 16918]);
});

test("a ticker is a ticker, unless a larger company has it as its whole name", () => {
  assert.deepEqual([pick("F"), pick("HP"), pick("VERI")], [["FORD MOTOR CO"], ["HP INC"], ["Veritone, Inc."]]);
});

test("a name stretched to a longer title says so, and an everyday opener is not stretched", () => {
  assert.equal(listedFilers(rows, "Costco", true)[0]?.read_as, true);
  assert.equal(listedFilers(rows, "PayPal", true)[0]?.read_as, undefined);
  const more = [{ cik: 1061219, ticker: "EPD", title: "ENTERPRISE PRODUCTS PARTNERS L.P.", tokens: filerTokens("ENTERPRISE PRODUCTS PARTNERS L.P.") }, ...rows];
  assert.deepEqual(listedFilers(more, "Enterprise", true), []);
});

test("a legal-name lookup does not stretch a bare name", () => {
  assert.deepEqual(listedFilers(rows, "Costco", false), []);
  assert.deepEqual(listedFilers(rows, "PayPal", false).map((f) => f.cik), [1633917]);
});

test("forms are read in the plural, and an annual report is not tied to the 10-K", () => {
  const a = filingAsk("How many 8-Ks has Costco filed in 2026?");
  assert.deepEqual([a.company, a.form, a.since], ["Costco", "8-K", "2026-01-01"]);
  assert.equal(filingAsk("When did ASML file its latest annual report?").annual_report, true);
  assert.equal(filingAsk("When did ASML file its latest 20-F annual report?").annual_report, undefined);
});

const search = (list: Array<[string, string]>): string => list.map(([cik, title]) => `<tr><td><a href="/cgi-bin/browse-edgar?action=getcompany&amp;CIK=${cik}&amp;owner=include">${cik}</a></td>
<td scope="row">${title}</td></tr>`).join("");
const sub = (name: string, filed: Array<[string, string, string]>) => ({ name, tickers: [], filings: { recent: { form: filed.map((f) => f[0]), filingDate: filed.map((f) => f[1]), acceptanceDateTime: filed.map(() => null),
  accessionNumber: filed.map((_, i) => `0001-26-00000${i}`), reportDate: filed.map((f) => f[2]), items: filed.map(() => ""), primaryDocument: filed.map(() => "d.htm") }, files: [] } });

test("silent namesakes are not answered for, and foreign annual reports are found", async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    if (u.endsWith("company_tickers.json")) return Response.json(Object.fromEntries(rows.map((r, i) => [i, { cik_str: r.cik, ticker: r.ticker, title: r.title }])));
    if (/browse-edgar.*company=nordstrom/.test(u)) return new Response("", { status: 503 });
    if (u.includes("browse-edgar")) return new Response(/company=cargill/.test(u) ? search([["0000884100", "Cargill, Inc"], ["0000884101", "Cargill Meat Corp"]]) : /company=stripe/.test(u) ? search([["0000000009", "Stripes Corp"]]) : "");
    if (u.includes("CIK0000884100")) return Response.json(sub("Cargill, Inc", [["10-K", "2011-05-26", "2011-03-31"]]));
    if (u.includes("CIK0000937966.json")) return Response.json(sub("ASML HOLDING NV", [["6-K", "2026-10-15", "2026-10-15"], ["20-F", "2026-02-25", "2025-12-31"]]));
    return Response.json({ units: {} });
  }) as typeof globalThis.fetch;
  const now = new Date("2026-12-28T00:00:00Z");
  assert.equal(await resolveCiks("Stripe", true), null, "EDGAR's search returns Stripes Corp, another name");
  const down = await monitorFilings("Nordstrom latest 10-K", "", "", now);
  assert.deepEqual([down.verdict, down.error], ["unknown", "upstream_unavailable"], "a search that failed does not say there is no such registrant");
  const cargill = await monitorFilings("What did Cargill report in its latest 10-K?", "", "", now);
  assert.equal(cargill.verdict, "not_found");
  assert.match(cargill.reason, /last filing of any kind on 2011-05-26/);
  assert.equal((await monitorFilings("Did Cargill file a 10-K in 2011?", "", "", now)).verdict, "filed", "the years it did file in are still answered");
  assert.equal((await monitorFilings("latest 10-K", "CIK 884100", "", now)).verdict, "filed", "a CIK names the filer whatever its age");
  const asml = await monitorFilings("When did ASML file its latest annual report with the SEC and on which form?", "ASML", "", now);
  assert.deepEqual([asml.verdict, asml.form_asked, asml.filing?.filed], ["filed", "20-F", "2026-02-25"]);
  const tenK = await monitorFilings("Did ASML file a 10-K in 2026?", "ASML", "", now);
  assert.equal(tenK.verdict, "not_filed");
  assert.match(tenK.reason, /annual report is a 20-F, the latest filed on 2026-02-25/);
  const which = await monitorFilings("latest 10-K", "Constellation", "", now);
  assert.equal(which.error, "ambiguous_company");
  assert.match(which.reason, /Constellation Energy Corp and CONSTELLATION BRANDS/);
});
