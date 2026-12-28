import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCik } from "../src/edgar";

// Held-out H133 (2026-12-06): "What is Amazon's most recent 10-Q filing?" answered "No SEC registrant matching Amazon was found".
// The registrant's title is "AMAZON COM INC": the brand name is the title less the legal form and ".com". A brand matches a title only when
// every other word of the title is generic.

function stubTickers(): () => void {
  const original = globalThis.fetch;
  const rows = [
    { cik_str: 1018724, ticker: "AMZN", title: "AMAZON COM INC" },
    { cik_str: 37996, ticker: "F", title: "FORD MOTOR CO" },
    { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." },
    { cik_str: 1652044, ticker: "GOOGL", title: "Alphabet Inc." },
    { cik_str: 7, ticker: "AMWL", title: "Amazon Wireless Holdings Of Texas Inc" },
  ];
  globalThis.fetch = (async (url: string) => {
    if (String(url).endsWith("company_tickers.json")) {
      return Response.json(Object.fromEntries([...rows, ...Array.from({ length: 1_001 }, (_, i) => ({ cik_str: 9_000_000 + i, ticker: `X${i}`, title: `Filler Holdings ${i}` }))].map((r, i) => [String(i), r])));
    }
    return new Response("", { status: 404 });
  }) as typeof globalThis.fetch;
  return () => { globalThis.fetch = original; };
}

test("a brand name resolves to its registrant when the title adds only generic words (H133)", async (t) => {
  t.after(stubTickers());
  assert.deepEqual(await resolveCik("Amazon"), { cik: 1018724, title: "AMAZON COM INC" });
  assert.deepEqual(await resolveCik("amazon.com"), { cik: 1018724, title: "AMAZON COM INC" });
  assert.deepEqual(await resolveCik("Apple"), { cik: 320193, title: "Apple Inc." });
});

test("a brand match never takes a registrant whose title adds a distinguishing word", async (t) => {
  t.after(stubTickers());
  // Without `search` (the company register's lookup of a legal name) a brand is not stretched to "FORD MOTOR CO"; with it, it is.
  assert.equal(await resolveCik("Ford"), null);
  assert.equal((await resolveCik("Ford", true))?.cik, 37996);
  assert.equal(await resolveCik("Wireless"), null);
});
