import { test } from "node:test";
import assert from "node:assert/strict";
import { macroIndicators, onsRollingReading } from "../src/macro";

// Held-out H046 (2026-12-06): "What is the current UK unemployment rate?" was the World Bank annual 2025 figure (4.7%) while the ONS
// monthly Labour Force Survey series MGSX (dataset LMS) said 4.6% for July to September 2026, released 2026-11-17.
// The fixture below is that series' own JSON shape (read from ons.gov.uk 2026-12-06): each month is a rolling three-month window
// labelled "2026 JUL-SEP" and dated by its middle month ("2026 AUG").
const MGSX = { months: [
  { date: "2026 JUN", value: "4.9", label: "2026 MAY-JUL" },
  { date: "2026 JUL", value: "4.7", label: "2026 JUN-AUG" },
  { date: "2026 AUG", value: "4.6", label: "2026 JUL-SEP" },
] };

test("the ONS rolling three-month rate: the latest window, its end month and its label", () => {
  assert.deepEqual(onsRollingReading(MGSX), { value: 4.6, period: "2026-09", label: "July to September 2026" });
  assert.deepEqual(onsRollingReading(MGSX, "2026-08"), { value: 4.7, period: "2026-08", label: "June to August 2026" });
  assert.equal(onsRollingReading(MGSX, "2027-01"), null);
  // A window that spans the new year is dated by its end month.
  const wrap = { months: [{ date: "2027 JAN", value: "4.5", label: "2026 DEC-FEB" }] };
  assert.deepEqual(onsRollingReading(wrap), { value: 4.5, period: "2027-02", label: "December 2026 to February 2027" });
  // A month with no value is skipped, never read as zero.
  assert.deepEqual(onsRollingReading({ months: [...MGSX.months, { date: "2026 SEP", value: "", label: "2026 AUG-OCT" }] }), { value: 4.6, period: "2026-09", label: "July to September 2026" });
});

test("UK unemployment is the ONS monthly series, named as such, and not the World Bank annual figure", async (t) => {
  const original = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    asked.push(u);
    if (u.includes("ons.gov.uk") && u.includes("/mgsx/lms/data")) return Response.json(MGSX);
    if (u.includes("worldbank")) return Response.json([{ page: 1 }, [{ date: "2025", value: 4.7 }]]);
    return new Response("", { status: 503 });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const r = await macroIndicators("What is the current UK unemployment rate?");
  assert.equal(r.verdict, "reported");
  assert.equal(r.indicators[0]!.value, 4.6);
  assert.equal(r.indicators[0]!.frequency, "monthly");
  assert.match(r.reason, /4\.6% in July to September 2026/);
  assert.match(r.reason, /three-month average/);
  assert.match(r.reason, /Office for National Statistics/);
  assert.doesNotMatch(r.reason, /World Bank/);
  assert.ok(!asked.some((u) => u.includes("worldbank")), "the World Bank is not asked when the ONS answers");
});
