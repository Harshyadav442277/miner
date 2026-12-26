/** Two shares, a movement and a market cap: each got one last price on production, 2026-12-25. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { lookupStockPrice } from "../src/stockprice";
import { comparedTickers, compareQuotes } from "../src/stock-extras";
import { openGate } from "./licence-fixtures";

openGate("yahoo");

async function withQuotes<T>(run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u instanceof Request ? u.url : u);
    if (url.includes("finance/chart")) {
      const tsla = url.includes("TSLA");
      return Response.json({ chart: { result: [{ meta: { symbol: tsla ? "TSLA" : "AAPL", longName: tsla ? "Tesla, Inc." : "Apple Inc.", currency: "USD", instrumentType: "EQUITY",
        regularMarketPrice: tsla ? 400 : 300, regularMarketTime: 1_798_135_200, chartPreviousClose: tsla ? 320 : 250 } }] } });
    }
    return new Response("", { status: 503 });
  }) as typeof globalThis.fetch;
  try { return await run(); } finally { globalThis.fetch = original; }
}

test("two shares are both quoted and the question answered", () => withQuotes(async () => {
  const r = await lookupStockPrice("Is Tesla stock higher than Apple stock?");
  assert.match(r.reason, /^Yes: Tesla, Inc\. \(TSLA\) at 400\.00 USD is priced higher than Apple Inc\. \(AAPL\) at 300\.00 USD/);
}));

test("a movement over a period leads with the percentage", () => withQuotes(async () => {
  const r = await lookupStockPrice("How much has Tesla stock risen this year?");
  assert.match(r.reason, /^Tesla, Inc\. \(TSLA\) is up 25\.00% so far this year, from 320\.00 to 400\.00 USD/);
}));

test("a market cap that cannot be read is said first", () => withQuotes(async () => {
  const r = await lookupStockPrice("What is the market cap of Apple?");
  assert.match(r.reason, /^The market capitalisation of Apple Inc\. was not retrieved\./);
}));

test("a share price comparison is not given for which rose more or which company is larger", () => withQuotes(async () => {
  assert.equal(comparedTickers("Has Tesla risen more than Apple this year?"), null);
  assert.equal(comparedTickers("Which has the higher revenue, Tesla or Apple?"), null);
  const r = await lookupStockPrice("Which has the larger market cap, Tesla or Apple?");
  assert.doesNotMatch(r.reason, /is priced higher than/);
  assert.match((await lookupStockPrice("Is Tesla or Apple stock higher?")).reason, /^Tesla, Inc\. \(TSLA\) at 400\.00 USD is priced higher/);
}));

test("two market capitalisations are computed and the larger named", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u instanceof Request ? u.url : u);
    const facts = url.match(/CIK(\d{10})\/dei\//);
    return facts ? Response.json({ units: { shares: [{ end: new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10), val: facts[1] === "0000320193" ? 15_000_000_000 : 3_000_000_000, accn: "a", form: "10-Q", filed: "2026-11-01" }] } }) : new Response("", { status: 404 });
  }) as typeof globalThis.fetch;
  try {
    const quote = async (t: string) => ({ ticker: t, name: t, verdict: "price", confidence: 0.9, price: t === "TSLA" ? 400 : 300, currency: "USD", reason: "" }) as Awaited<ReturnType<typeof lookupStockPrice>>;
    const r = await compareQuotes("Is Tesla's market cap larger than Apple's?", ["TSLA", "AAPL"], quote);
    assert.match(r!.reason, /^No: AAPL has the larger market capitalisation, about \$4\.50 trillion, against \$1\.20 trillion for TSLA/);
  } finally { globalThis.fetch = original; }
});
