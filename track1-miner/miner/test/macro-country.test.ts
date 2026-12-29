import assert from "node:assert/strict";
import { test } from "node:test";
import { countryCode, macroIndicators } from "../src/macro";

test("the country parameter is read as ISO-2, ISO-3 or a name", () => {
  for (const [p, want] of [["DE", "DE"], ["jp", "JP"], ["GB", "GB"], ["uk", "GB"], ["DEU", "DE"], ["jpn", "JP"], ["Germany", "DE"],
    ["United Kingdom", "GB"], ["euro area", "EA"], ["in", "IN"], ["", null], ["zz", null]] as const) assert.equal(countryCode(p), want, p);
});

test("the latest unemployment rate is the monthly one wherever a monthly one is read", async (t) => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string) => {
    const url = String(u), geo = /une_rt_m\?geo=([A-Z0-9]+)/.exec(url)?.[1];
    if (geo) return Response.json({ value: geo === "AT" ? {} : { 0: 5.1, 1: 5.3 }, dimension: { time: { category: { index: { "2026-09": 0, "2026-10": 1, "2026-11": 2 } } } } });
    if (url.includes("worldbank")) return Response.json([{}, [{ date: "2025", value: 6.2 }]]);
    throw new Error(`unexpected ${url}`);
  }) as typeof fetch;
  t.after(() => { globalThis.fetch = real; });
  const ask = async (country: string, question = "") => { const i = (await macroIndicators(question, "unemployment rate", country)).indicators[0]!; return [i.value, i.period, i.frequency, i.source.split(" ")[0]]; };
  for (const c of ["Belgium", "CZ", "NOR", "Switzerland"]) assert.deepEqual(await ask(c), [5.3, "2026-10", "monthly", "Eurostat"], c);
  assert.deepEqual(await ask("LU", "What is the latest unemployment rate in Luxembourg?"), [5.3, "2026-10", "monthly", "Eurostat"]);
  // No monthly value there, no monthly series, a question that names the World Bank: annual, and said to be.
  for (const [c, q] of [["AT", ""], ["Kenya", ""], ["SK", "What is the World Bank's unemployment rate for Slovakia?"]] as const) assert.deepEqual(await ask(c, q), [6.2, "2025", "annual", "World"], c);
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
