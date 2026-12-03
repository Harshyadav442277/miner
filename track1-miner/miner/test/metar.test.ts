import { test } from "node:test";
import assert from "node:assert/strict";
import { HEDGE_MS, MAX_KM, km, nearest, nearestObservation, stationName } from "../src/metar";

const NOW = Date.parse("2026-11-17T10:10:00Z");
const at = (iso: string): number => Date.parse(iso) / 1000;
// Shapes as returned by aviationweather.gov on 2026-11-17 for a bbox around London.
const ROWS = [
  { icaoId: "EGWU", name: "Northolt, EN, GB", lat: 51.549, lon: -0.417, temp: 13, obsTime: at("2026-11-17T10:05:00Z") },
  { icaoId: "EGLL", name: "London/Heathrow Intl, EN, GB", lat: 51.477, lon: -0.461, temp: 12, obsTime: at("2026-11-17T09:50:00Z") },
  { icaoId: "EGLC", name: "London City Arpt, EN, GB", lat: 51.505, lon: 0.055, temp: 13, obsTime: at("2026-11-17T10:00:00Z") },
];

test("the nearest fresh station with a temperature is chosen, with its distance", () => {
  const o = nearest(ROWS, 51.507, -0.128, NOW); // central London
  assert.equal(o?.station, "EGLC");
  assert.equal(o?.temp_c, 13);
  assert.equal(o?.name, "London City Arpt");
  assert.equal(o?.observed_at, "2026-11-17T10:00:00.000Z");
  assert.ok(o!.distance_km >= 12 && o!.distance_km <= 14);
});

test("a stale, future-dated, temperature-less or distant report is never used", () => {
  const stale = [{ ...ROWS[2], obsTime: at("2026-11-17T07:59:00Z") }];
  assert.equal(nearest(stale, 51.507, -0.128, NOW), null);
  const future = [{ ...ROWS[2], obsTime: at("2026-11-17T11:00:00Z") }];
  assert.equal(nearest(future, 51.507, -0.128, NOW), null);
  assert.equal(nearest([{ ...ROWS[2], temp: null }], 51.507, -0.128, NOW), null);
  assert.equal(nearest(ROWS, 48.857, 2.352, NOW), null); // Paris: London stations are ~340 km away
  assert.ok(km(51.507, -0.128, 48.857, 2.352) > MAX_KM);
});

test("station names lose the API's region code and country", () => {
  assert.equal(stationName("Tokyo/Haneda Intl, 13, JP"), "Tokyo/Haneda Intl");
  assert.equal(stationName("Ulan-Bator/Khaan Arpt, 1, MN"), "Ulan-Bator/Khaan Arpt");
  assert.equal(stationName("London City Arpt, EN, GB"), "London City Arpt");
  assert.equal(stationName("New York/Downtown, NY, US"), "New York/Downtown");
  assert.equal(stationName("Northolt"), "Northolt");
});

test("a body that is not a list of reports gives no observation", () => {
  assert.equal(nearest({ error: "bad" }, 51.5, -0.1, NOW), null);
  assert.equal(nearest(undefined, 51.5, -0.1, NOW), null);
});

test("a slow first read is hedged by a second, and the reading is reused for the same place (2026-12-03 audit)", async (t) => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (_u: string, init?: { signal?: AbortSignal }) => {
    calls += 1;
    if (calls === 1) {
      // The first read hangs until it is aborted, as the service did for 4 of 10 cities.
      return new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("timeout"))));
    }
    return new Response(JSON.stringify(ROWS), { status: 200 });
  }) as unknown as typeof fetch;
  t.after(() => { globalThis.fetch = real; });
  const started = Date.now();
  const o = await nearestObservation(51.507, -0.128, 5_000, NOW);
  assert.equal(o?.station, "EGLC");
  assert.ok(Date.now() - started < 5_000 && Date.now() - started >= HEDGE_MS - 50, "answered by the hedge, before the first read's limit");
  const again = await nearestObservation(51.51, -0.13, 5_000, NOW + 60_000);
  assert.equal(again?.station, "EGLC", "the same place, asked another way, gets the same station");
  assert.equal(calls, 2, "the second ask is served from the cached reading");
});
