/** Margin, dividend yield and two-company questions, from the SEC concept shapes read on 2026-12-25. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { getFinancialData } from "../src/financial";
import { compareAnswer, dividendAnswer, marginAnswer } from "../src/filed-ratios";
import { openGate } from "./licence-fixtures";

openGate("yahoo");

const fact = (start: string, end: string, val: number) => ({ start, end, val, fy: 2025, fp: "FY", form: "10-K", filed: "2026-02-20" });
const YEAR = (val: number) => [fact("2025-01-01", "2025-12-31", val)];
const CONCEPTS: Record<string, Record<string, unknown[]>> = {
  "0000021344": { CommonStockDividendsPerShareCashPaid: [fact("2024-01-01", "2024-12-31", 1.94), ...YEAR(2.04)], Revenues: YEAR(48_000_000_000), NetIncomeLoss: YEAR(12_000_000_000) },
  "0000320193": { Revenues: YEAR(478_000_000_000) },
  "0000789019": { Revenues: YEAR(300_000_000_000) },
};

async function withSec<T>(run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u instanceof Request ? u.url : u);
    if (url.includes("finance/chart")) return Response.json({ chart: { result: [{ meta: { longName: "The Coca-Cola Company", currency: "USD", regularMarketPrice: 93.6, regularMarketDayHigh: 94, regularMarketDayLow: 93 } }] } });
    const m = url.match(/CIK(\d{10})\/us-gaap\/(\w+)\.json/);
    const facts = m ? CONCEPTS[m[1]!]?.[m[2]!] : undefined;
    if (!facts) return new Response("", { status: 404 });
    return Response.json({ units: { [m![2]!.includes("PerShare") ? "USD/shares" : "USD"]: facts } });
  }) as typeof globalThis.fetch;
  try { return await run(); } finally { globalThis.fetch = original; }
}

test("a dividend yield leads with the yield and names its inputs, not a day range", () => withSec(async () => {
  const r = await getFinancialData("What is the dividend yield of Coca-Cola?");
  assert.match(r.reason, /^The Coca-Cola Company's dividend yield is about 2\.18%: dividends of \$2\.04 a share for fiscal 2025, ended 2025-12-31 .* price of 93\.60 USD\./);
}));

test("a company with no filed dividend gets no yield and no claim that it pays none", () => withSec(async () => {
  const r = await getFinancialData("Does Tesla pay a dividend?");
  assert.equal(r.verdict, "not_found");
  assert.match(r.reason, /^No dividend per share was found in TSLA's annual SEC XBRL data/);
}));

test("a profit margin is computed from net income over revenue", () => withSec(async () => {
  const r = await getFinancialData("What is Coca-Cola's profit margin?");
  assert.match(r.reason, /^The Coca-Cola Company's net profit margin was 25\.0% for fiscal 2025/);
}));

test("two companies and one figure: both are read and the higher named", () => withSec(async () => {
  const r = await getFinancialData("Which company has higher revenue, Microsoft or Apple?");
  assert.match(r.reason, /^Apple Inc\. reported the higher revenue, \$478\.00 billion .* against Microsoft Corporation's \$300\.00 billion/);
  assert.match((await getFinancialData("Is Microsoft's revenue higher than Apple's?")).reason, /^No: Apple Inc\./);
}));

test("which of two is not answered yes, and growth, dates and other margins are not answered with a level", () => withSec(async () => {
  assert.match((await getFinancialData("Is revenue higher at Microsoft or Apple?")).reason, /^Apple Inc\. reported the higher revenue/);
  assert.equal(await compareAnswer("Whose revenue grew faster, Apple or Microsoft?"), null);
  assert.equal(await dividendAnswer("When is Coca-Cola's next dividend?", "KO", async () => 93.6), null);
  assert.equal(await marginAnswer("What is Coca-Cola's EBITDA margin?", "KO"), null);
  assert.equal(await marginAnswer("What is Coca-Cola's free cash flow margin?", "KO"), null);
}));
