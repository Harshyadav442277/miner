import { test } from "node:test";
import assert from "node:assert/strict";
import { countryCode, data360Row, dollars, macroIndicators, people } from "../src/macro";
import { iso3 } from "../src/iso3";

const rows = (values: Record<string, string | null>) => ({ count: 1, value: Object.entries(values).map(([TIME_PERIOD, OBS_VALUE]) => ({ TIME_PERIOD, OBS_VALUE })) });
type Reply = (signal: AbortSignal | null | undefined) => Promise<Response>;
const json = (body: unknown): Reply => async () => Response.json(body);
const hang: Reply = (signal) => new Promise((_, stop) => signal?.addEventListener("abort", () => stop(new Error("timeout"))));
const refuse: Reply = async () => new Response("", { status: 503 });

async function serve<T>(api: Reply, data360: Reply, run: (asked: string[]) => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = ((u: string | URL | Request, init?: RequestInit) => {
    asked.push(String(u));
    return (new URL(String(u)).hostname === "data360api.worldbank.org" ? data360 : api)(init?.signal);
  }) as typeof fetch;
  try { return await run(asked); } finally { globalThis.fetch = real; }
}

test("a World Bank API that hangs or fails is answered from the same database's other API", async () => {
  await serve(hang, json(rows({ 2019: "3.25", 2020: "4.12345", 2021: null })), async (asked) => {
    const started = Date.now();
    const r = await macroIndicators("What was inflation in Fiji?");
    assert.deepEqual([r.verdict, r.indicators[0]!.value, r.indicators[0]!.period, r.indicators[0]!.frequency], ["reported", 4.1235, "2020", "annual"]);
    assert.ok(Date.now() - started < 4_000);
    assert.match(asked.find((u) => u.includes("data360"))!, /INDICATOR=WB_WDI_FP_CPI_TOTL_ZG&REF_AREA=FJI$/);
  });
  await serve(refuse, json(rows({ 2018: "2.5" })), async (asked) => {
    const r = await macroIndicators("What was inflation in Fiji in 2018?");
    assert.deepEqual([r.indicators[0]!.value, r.indicators[0]!.period], [2.5, "2018"]);
    assert.ok(asked.some((u) => /REF_AREA=FJI&timePeriodFrom=2018&timePeriodTo=2018$/.test(u)));
  });
});

test("the first API's quick answer stands alone, and an answer of no value is one", async () => {
  await serve(json([{}, [{ date: "2017", value: 1.5 }]]), hang, async (asked) => {
    assert.equal((await macroIndicators("What was inflation in Samoa in 2017?")).indicators[0]!.value, 1.5);
    assert.equal(asked.length, 1);
  });
  await serve(json([{}, null]), hang, async () => assert.equal((await macroIndicators("What was inflation in Samoa in 2016?")).error, "not_covered"));
});

test("when neither gives a figure the answer is an outage, not a finding", async () => {
  for (const other of [refuse, json(rows({}))]) {
    await serve(refuse, other, async () => {
      const r = await macroIndicators("What was inflation in Tonga in 2015?");
      assert.deepEqual([r.verdict, r.error, r.indicators.length], ["unknown", "upstream_unavailable", 0]);
      assert.match(r.reason, /did not answer in time/);
    });
  }
});

test("Data360 rows: the year asked or the latest with a value; codes both ways", () => {
  assert.deepEqual(data360Row(rows({ 2001: "5", 2003: "", 2002: "0" }), null), { date: "2002", value: 0 });
  assert.equal(data360Row(rows({ 2001: "5" }), 2002), null);
  for (const bad of [null, {}, { value: [{ TIME_PERIOD: "2001-Q1", OBS_VALUE: "3" }, { TIME_PERIOD: "2001", OBS_VALUE: "n/a" }] }]) assert.equal(data360Row(bad, null), null);
  assert.deepEqual([iso3("EA"), iso3("KE"), iso3("zz"), countryCode("FJI"), countryCode("TCD")], ["EMU", "KEN", undefined, "FJ", "TD"]);
});

test("a small economy or population is not rounded to nothing", () => {
  assert.deepEqual([2.5e12, 4.17e9, 6.2e7].map(dollars), ["$2.50 trillion", "$4.17 billion", "$62.0 million"]);
  assert.deepEqual([1.4e9, 9_646].map(people), ["1400.0 million", "9,646"]);
});
