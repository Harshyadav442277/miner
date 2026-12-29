import { test } from "node:test";
import assert from "node:assert/strict";
import { macroIndicators, regionsAsked } from "../src/macro";

test("a country parameter does not end what the question compares", () => {
  assert.deepEqual(regionsAsked("Was inflation higher in Peru or in Chile in 2019?", "PE"), ["PE", "CL"]);
  assert.deepEqual(regionsAsked("Was inflation higher in Peru or in Chile in 2019?", "Chile"), ["CL", "PE"]);
  assert.deepEqual(regionsAsked("", "Peru, Chile and Brazil"), ["PE", "CL", "BR"]);
  for (const [q, c] of [["What was inflation in Peru?", "PE"], ["", "PE"], ["", "Trinidad & Tobago"], ["Unemployment and inflation in Peru", "PE"]] as const) assert.deepEqual(regionsAsked(q, c), [], q + c);
});

/** The World Bank's values by country for whatever year is asked; a country not listed has none, and "down" does not answer. */
async function wdi<T>(values: Record<string, number | "down">, run: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) => {
    const m = /country\/([A-Z]+)\/.*date=(\d{4})/.exec(String(u));
    const v = m ? values[m[1]!] : undefined;
    if (!m || v === "down") return new Response("", { status: 503 });
    return Response.json([{}, v === undefined ? null : [{ date: m[2], value: v }]]);
  }) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = real; }
}

test("each country asked about has its figure, or is named as having none", async () => {
  await wdi({ PE: 2.14, CL: 2.25, BR: 3.73 }, async () => {
    const two = await macroIndicators("Was inflation higher in Peru or in Chile in 2019?", "inflation", "PE");
    assert.match(two.reason, /^Chile has the higher consumer price inflation: 2\.25% \(2019, .*\), against 2\.14% .* in Peru\.$/);
    assert.deepEqual([two.indicators.map((i) => i.region), two.regions], [["PE", "CL"], ["PE", "CL"]]);
    const three = await macroIndicators("Compare 2018 inflation in Peru, Chile and Brazil", "", "");
    assert.match(three.reason, /^Brazil has the highest consumer price inflation of those read; .*Peru was 2\.14%.*Chile was 2\.25%.*Brazil was 3\.73%/);
  });
  await wdi({ PE: 2.5, CL: "down" }, async () => {
    const gap = await macroIndicators("Compare inflation in Peru and Chile in 2017", "", "PE");
    assert.deepEqual([gap.confidence, gap.indicators.length], [0.6, 1]);
    assert.match(gap.reason, /Peru was 2\.5% in 2017 .*; no figure for Chile is given, because its publisher did not answer\./);
    const none = await macroIndicators("Compare inflation in Peru and Bolivia in 2016", "", "PE");
    assert.match(none.reason, /no figure for Bolivia is given, because none is published/);
  });
});
