import { test } from "node:test";
import assert from "node:assert/strict";
import { closeAsk, priceKind, priceKindConflict, resolveClose } from "../src/priceclose";
import { fomcAsk, judge, resolveFomc } from "../src/fomc";
import { coverage, directionConflict } from "../src/eventoutcome";

// G423, 2026-12-05 audit: "Did Bitcoin close above $100,000 on December 31, 2025?" was answered Yes from the market
// "Will Bitcoin reach $100,000 by December 31, 2025?" (Bitcoin closed 2025 near $87,500); "Did the Fed change rates at
// the January 2026 meeting?" was answered Yes from the market "No change in Fed interest rates after January 2026
// meeting?" (the Committee held).

const NOW = new Date("2026-12-05T12:00:00Z");

test("a close is not a touch, and a point-in-time market is neither", () => {
  assert.equal(priceKind("Did Bitcoin close above $100,000 on December 31, 2025?"), "close");
  assert.equal(priceKind("Will Bitcoin reach $100,000 by December 31, 2025?"), "touch");
  assert.equal(priceKind("Will the price of Bitcoin be above $100,000 on December 31?"), null);
  assert.equal(priceKindConflict("Did Bitcoin close above $100,000 on December 31, 2025?", "Will Bitcoin reach $100,000 by December 31, 2025?"), true);
  assert.equal(priceKindConflict("Did Bitcoin hit $100,000 in 2025?", "Will Bitcoin reach $100,000 by December 31, 2025?"), false);
  assert.equal(coverage("Did Bitcoin close above $100,000 on December 31, 2025?", "Will Bitcoin reach $100,000 by December 31, 2025?"), 0);
});

test("a close question names a level, a side and a past day", () => {
  assert.deepEqual(closeAsk("Did Bitcoin close above $100,000 on December 31, 2025?", NOW), { direction: "above", level: 100_000, date: "2025-12-31", or_equal: false });
  assert.deepEqual(closeAsk("Did ETH close below 3k at the end of 2025?", NOW), { direction: "below", level: 3_000, date: "2025-12-31", or_equal: false });
  assert.equal(closeAsk("Did Bitcoin close above $100,000 on December 31, 2026?", NOW), null, "a day that has not ended");
  assert.equal(closeAsk("Did Bitcoin reach $100,000 on December 31, 2025?", NOW), null, "a touch");
});

test("a close question is settled from the day's close, Yes and No", async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    if (String(url).includes("bitstamp.net/api/v2/ohlc/btcusd")) {
      const start = new URL(String(url)).searchParams.get("start")!;
      return Response.json({ data: { ohlc: [{ timestamp: start, open: "88390.00", high: "89079.00", low: "87085.00", close: "87496.00", volume: "1" }] } });
    }
    throw new Error(`unexpected ${url}`);
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const no = await resolveClose("Did Bitcoin close above $100,000 on December 31, 2025?", NOW);
  assert.equal(no?.outcome, "No");
  assert.equal(no?.venue, "Bitstamp");
  assert.match(no?.reason ?? "", /^No: Bitcoin closed at \$87,496 on 2025-12-31, below the \$100,000 level asked about/);
  assert.equal((await resolveClose("Did Bitcoin close above $80,000 on December 31, 2025?", NOW))?.outcome, "Yes");
  assert.equal((await resolveClose("Did Bitcoin close below $80,000 on December 31, 2025?", NOW))?.outcome, "No");
});

test("what is asked about a Fed meeting is read as a month, a move and a size", () => {
  assert.deepEqual(fomcAsk("Did the Fed cut rates by 25 bps at its December 2025 meeting?"), { month: "2025-12", kind: "cut", bps: 25 });
  assert.deepEqual(fomcAsk("Did the Federal Reserve change interest rates at the January 2026 meeting?"), { month: "2026-01", kind: "change" });
  assert.deepEqual(fomcAsk("Did the FOMC hold rates in March 2026?"), { month: "2026-03", kind: "hold" });
  assert.equal(fomcAsk("What was the federal funds target range after the December 2025 FOMC meeting?")?.kind, "range");
  assert.equal(fomcAsk("Did the Fed cut rates by December 2025?"), null, "'by' a month is every meeting up to it");
  assert.equal(fomcAsk("Did the ECB cut rates in December 2025?"), null);
  assert.equal(fomcAsk("Did the Fed cut rates in 2025?"), null);
  assert.equal(judge({ month: "2025-12", kind: "cut", bps: 25 }, -25), true);
  assert.equal(judge({ month: "2025-12", kind: "cut", bps: 50 }, -25), false);
  assert.equal(judge({ month: "2025-12", kind: "cut", bps: 50, atLeast: true }, -75), true);
  assert.equal(judge({ month: "2026-01", kind: "change" }, 0), false);
});

function nyFed(ranges: Array<[string, number, number]>): typeof globalThis.fetch {
  return (async (url: string) => {
    assert.match(String(url), /markets\.newyorkfed\.org\/api\/rates\/unsecured\/effr\/search\.json/);
    return Response.json({ refRates: ranges.map(([d, f, to]) => ({ effectiveDate: d, targetRateFrom: f, targetRateTo: to })) });
  }) as typeof globalThis.fetch;
}

test("a decision is read from the target range before and after it", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = nyFed([["2025-12-09", 3.75, 4.0], ["2025-12-10", 3.75, 4.0], ["2025-12-11", 3.5, 3.75], ["2025-12-12", 3.5, 3.75]]);
  const cut = await resolveFomc("Did the Fed cut rates by 25 bps at its December 2025 meeting?", NOW);
  assert.equal(cut?.outcome, "Yes");
  assert.match(cut?.reason ?? "", /lowered the target range by 25 basis points, from 3\.75%–4\.00% to 3\.50%–3\.75% at its December 2025 meeting \(decision 2025-12-10\)/);
  assert.equal((await resolveFomc("Did the Fed hold rates at its December 2025 meeting?", NOW))?.outcome, "No");
  const range = await resolveFomc("What was the federal funds target range after the December 2025 FOMC meeting?", NOW);
  assert.equal(range?.outcome, "3.50% to 3.75%");
  globalThis.fetch = nyFed([["2026-01-27", 3.5, 3.75], ["2026-01-28", 3.5, 3.75], ["2026-01-29", 3.5, 3.75], ["2026-01-30", 3.5, 3.75]]);
  const held = await resolveFomc("Did the Federal Reserve change interest rates at the January 2026 meeting?", NOW);
  assert.equal(held?.outcome, "No", "a hold is not a change");
  assert.equal((await resolveFomc("Did the Fed hold rates at the January 2026 meeting?", NOW))?.outcome, "Yes");
  const none = await resolveFomc("Did the Fed cut rates at its February 2026 meeting?", NOW);
  assert.equal(none?.outcome, "No");
  assert.match(none?.reason ?? "", /no scheduled meeting in February 2026/);
  assert.equal(await resolveFomc("Did the Fed cut rates at its December 2026 meeting?", NOW), null, "not yet decided");
});

test("a market that says no change cannot answer a question about a change", () => {
  assert.equal(directionConflict("Did the Federal Reserve change interest rates at the January 2026 meeting?", "No change in Fed interest rates after January 2026 meeting?"), true);
  assert.equal(directionConflict("Did the Fed hold interest rates at the January 2026 meeting?", "No change in Fed interest rates after January 2026 meeting?"), false);
  assert.equal(directionConflict("Is there no change in rates?", "No change in Fed interest rates after January 2026 meeting?"), false);
});

test("April 2024's meeting ended on 1 May, and a hold question for a month without a meeting is not answered No (review, 2026-12-05)", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = nyFed([["2024-05-01", 5.25, 5.5], ["2024-05-02", 5.25, 5.5], ["2024-05-03", 5.25, 5.5]]);
  const apr = await resolveFomc("Did the Fed hold rates at its April 2024 meeting?", NOW);
  assert.equal(apr?.outcome, "Yes");
  assert.match(apr?.reason ?? "", /decision 2024-05-01/);
  const feb = await resolveFomc("Did the Fed hold rates at its February 2026 meeting?", NOW);
  assert.equal(feb?.outcome, "No meeting");
  assert.match(feb?.reason ?? "", /^The Federal Open Market Committee had no scheduled meeting in February 2026.* neither a hold nor a change/);
});
