import assert from "node:assert/strict";
import { test } from "node:test";
import { countryCode, macroIndicators } from "../src/macro";

test("the country parameter is read as ISO-2, ISO-3 or a name", () => {
  for (const [p, want] of [["DE", "DE"], ["jp", "JP"], ["GB", "GB"], ["uk", "GB"], ["DEU", "DE"], ["jpn", "JP"], ["Germany", "DE"],
    ["United Kingdom", "GB"], ["euro area", "EA"], ["in", "IN"], ["", null], ["zz", null]] as const) assert.equal(countryCode(p), want, p);
});

test("the intent's own unemployment request reads the World Bank series it names", async (t) => {
  const real = globalThis.fetch;
  const seen: string[] = [];
  globalThis.fetch = (async (u: string) => {
    seen.push(String(u));
    return Response.json([{}, [{ date: "2025", value: 3.7 }]]);
  }) as typeof fetch;
  t.after(() => { globalThis.fetch = real; });
  const r = await macroIndicators("", "unemployment rate", "US");
  assert.equal(r.indicators[0]?.series, "SL.UEM.TOTL.ZS");
  assert.match(seen[0]!, /country\/US\/indicator\/SL\.UEM\.TOTL\.ZS/);
});
