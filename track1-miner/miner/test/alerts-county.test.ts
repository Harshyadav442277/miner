import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsFor, namesCounty } from "../src/alertcheck";

test("namesCounty reads zone and county area names", () => {
  assert.ok(namesCounty("Coastal Palm Beach County; Coastal Miami Dade County", "Miami-Dade"));
  assert.ok(namesCounty("Miami-Dade, FL", "Miami-Dade"));
  assert.ok(namesCounty("Far South Miami-Dade County", "Miami-Dade"));
  assert.ok(!namesCounty("Coastal Broward County", "Miami-Dade"));
  assert.ok(!namesCounty("New York", "York"));
});

test("a county's coastal alert is added to the point's alerts", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string) => new Response(JSON.stringify({ features: String(u).includes("?area=FL")
    ? [{ properties: { event: "Rip Current Statement", areaDesc: "Coastal Miami Dade County" } }, { properties: { event: "Flood Warning", areaDesc: "Orange, FL" } }]
    : [] }))) as typeof fetch;
  try {
    const got = await alertsFor({ location: "Miami-Dade County, Florida, United States", latitude: 25.6, longitude: -80.6 });
    assert.deepEqual(got?.map((a) => a.event), ["Rip Current Statement"]);
  } finally { globalThis.fetch = real; }
});
