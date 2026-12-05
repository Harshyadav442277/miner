import { test } from "node:test";
import assert from "node:assert/strict";
import { blsReading, periodAsked } from "../src/macro";

// G423 (new audit, 2026-12-05): "unemployment in October 2026" was answered with November's figure, "CPI in September
// 2025" with September 2026's, and "March 2031" with the latest print.

const NOW = new Date("2026-12-05T00:00:00Z");

test("a month, a quarter or a future period named in the question is read as such", () => {
  assert.deepEqual(periodAsked("What was the US unemployment rate in October 2026?", NOW), { kind: "month", ym: "2026-10" });
  assert.deepEqual(periodAsked("US CPI for Sept 2025", NOW), { kind: "month", ym: "2025-09" });
  assert.deepEqual(periodAsked("inflation 2025-09", NOW), { kind: "month", ym: "2025-09" });
  assert.deepEqual(periodAsked("US unemployment in March 2031?", NOW), { kind: "future", label: "2031-03" });
  assert.deepEqual(periodAsked("What was the US GDP growth rate in Q2 2025?", NOW), { kind: "quarter", label: "Q2 2025" });
  assert.deepEqual(periodAsked("GDP growth of Japan in 2031", NOW), { kind: "future", label: "2031" });
  assert.equal(periodAsked("What was inflation in the US in 2023?", NOW), null, "a past year is the annual path's");
  assert.equal(periodAsked("What is the latest US CPI?", NOW), null);
});

test("BLS rows are read for the month asked, never the latest in its place", () => {
  const row = (year: string, m: string, value: string) => ({ year, period: `M${m}`, value });
  const body = { Results: { series: [{ data: [row("2026", "11", "4.0"), row("2026", "10", "-"), row("2026", "09", "4.1"), row("2025", "09", "4.3"), row("2024", "09", "4.2")] }] } };
  assert.deepEqual(blsReading(body, false), { value: 4, period: "2026-11" });
  assert.deepEqual(blsReading(body, false, "2026-09"), { value: 4.1, period: "2026-09" });
  assert.equal(blsReading(body, false, "2026-10"), null, "a month BLS did not publish is not replaced");
  assert.equal(blsReading(body, false, "2026-12"), null, "a month not yet in the series");
  assert.deepEqual(blsReading(body, true, "2025-09"), { value: 2.4, period: "2025-09" }, "year on year needs the year before");
});

test("ordinary ways of asking about a company name it (G423 audit)", async () => {
  const { registrySubject } = await import("../src/registry");
  for (const [q, want] of [["Tell me about Tata Consultancy Services Limited", "Tata Consultancy Services Limited"], ["Look up Volkswagen AG", "Volkswagen AG"],
    ["Details of Barclays PLC", "Barclays PLC"], ["Who owns Instagram?", "Instagram"], ["I need facts about Nestle AG please", "Nestle AG"]] as const) {
    assert.equal(registrySubject(q).name, want, q);
  }
  assert.equal(registrySubject("What time is it?").name, "");
});

test("a geocoder hit named after a word of the question is not the place asked for (G423 audit)", async () => {
  const { geocode } = await import("../src/weather-upstream");
  const hit = (name: string) => (async () => Response.json([{ lat: "-25.3", lon: "-57.6", display_name: name }])) as unknown as typeof fetch;
  assert.equal(await geocode("Weather in Xyzzyville for the next 3 days", 2_000, hit("Weather, Región Oriental, Paraguay")), null);
  assert.equal((await geocode("Reykjavik", 2_000, hit("Reykjavík, Capital Region, Iceland")))?.name, "Reykjavík, Capital Region, Iceland");
});
