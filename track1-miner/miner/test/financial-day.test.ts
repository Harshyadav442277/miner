import { test } from "node:test";
import assert from "node:assert/strict";
import { getFinancialData } from "../src/financial";

test("a day's high asked of a coin is read from that day's candle", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string) => {
    const start = new URL(String(u)).searchParams.get("start");
    return new Response(JSON.stringify({ data: { ohlc: [{ timestamp: start, open: "1", high: "1950.5", low: "0.5", close: "2" }] } }));
  }) as typeof fetch;
  try {
    const r = await getFinancialData("What was the daily high of ETH-USD on Bitstamp on 2026-07-29 (UTC day)?");
    assert.match(r.reason, /^The daily high of ETH\/USD on Bitstamp on 2026-07-29 \(UTC\) was 1,950\.5 US dollars/);
  } finally {
    globalThis.fetch = real;
  }
});
