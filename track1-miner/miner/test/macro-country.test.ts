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

test("a country whose withdrawn code shares its name is found under the live one", () => {
  for (const [p, want] of [["Vietnam", "VN"], ["Benin", "BJ"], ["Russia", "RU"], ["France", "FR"], ["Zimbabwe", "ZW"], ["Timor-Leste", "TL"]] as const) assert.equal(countryCode(p), want, p);
});

test("a read that hangs is asked again beside it, and an annual figure keeps its published places", async (t) => {
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (async () => {
    if (++n === 1) return new Promise<Response>(() => undefined);
    return Response.json([{}, [{ date: "2019", value: 5.014 }]]);
  }) as typeof fetch;
  t.after(() => { globalThis.fetch = real; });
  const at = Date.now();
  const r = await macroIndicators("What was Kenya's unemployment rate in 2019?");
  assert.equal(r.indicators[0]?.value, 5.014);
  assert.match(r.reason, /Kenya was 5\.014% in 2019/);
  assert.ok(Date.now() - at < 3_000);
});
