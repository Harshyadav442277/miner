import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import * as http from "node:http";
import { extractCoords, impossibleCoords } from "../src/extract";
import { handleRequest } from "../src/handler";

test("coordinates out of range are recognised in every form they are sent in", () => {
  for (const s of ["91.2,10.5", "Rain at 12.5, -190.25 tomorrow?", "latitude 120 and longitude 30", "lat 10.5 lon 1810.2", "weather at 95, 20", "120.5°N, 20°E", "(100.5; 13.7)"]) assert.ok(impossibleCoords(s), s);
  for (const s of ["", "Paris", "45.5,-73.6", "latitude 12.97 and longitude 77.59", "48.85 N, 2.35 E", "Will it rain on March 3, 2027?", "Is it safe for 100,200 people in Oslo?", "above 95, below 20 in Oslo?", "at 100,200 feet"]) {
    assert.equal(impossibleCoords(s), null, s);
  }
  assert.equal(extractCoords("45.5, 1200.1"), null, "a longer number is not cut to a longitude");
  assert.deepEqual(extractCoords("lat -8.5, lon 179.25"), { lat: -8.5, lon: 179.25 });
});

test("a weather request for them is refused, and nothing is looked up", async () => {
  const real = globalThis.fetch;
  const server = http.createServer(handleRequest);
  await new Promise<void>((go) => server.listen(0, go));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let reads = 0;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).startsWith(base)) return real(input, init);
    reads++;
    throw new Error("nothing should be read");
  }) as typeof fetch;
  try {
    for (const path of ["/weather-forecast?location=91.2,10.5&query=Temperature%20at%2091.2,10.5", "/weather-forecast?latitude=10&longitude=181.5&hours=24", "/weather-forecast?query=Will%20it%20snow%20at%20-95.1,%2020.2%3F",
      "/storm-alert?location=91.2,10.5"]) {
      const r = await (await fetch(base + path)).json() as { verdict: string; error: string; temperature_c?: unknown; answer: string };
      assert.deepEqual([r.verdict, r.error, r.temperature_c ?? null], ["unknown", "invalid_coordinates", null], path);
      assert.match(r.answer, /are not a place on Earth/);
    }
    assert.equal(reads, 0);
  } finally {
    globalThis.fetch = real;
    server.close();
  }
});
