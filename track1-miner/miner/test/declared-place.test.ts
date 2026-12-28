import { test } from "node:test";
import assert from "node:assert/strict";
import { placeCandidates, qualifiedPlace } from "../src/extract";
import { resolvePlace } from "../src/storm";
import { geocode, resetGeocodeCache } from "../src/weather-upstream";

// "Will it rain in Hobart in the next 24 hours?" with location=Hobart was forecast for a church in Hobart, Indiana: the question
// offered "Hobart in the" to the geocoder before "Hobart", and the declared place was not used (production, 2026-12-28).

test("a time phrase after a place never joins it", () => {
  for (const [q, place] of [
    ["Will it rain in Hobart in the next 24 hours?", "Hobart"],
    ["will it snow in tromso within the next 12 hours", "tromso"],
    ["Will it rain in Galway in 6 hours?", "Galway"],
    ["Is snow expected in Quebec City by Friday?", "Quebec City"],
    ["how windy will it be in wellington in the morning", "wellington"],
  ] as const) {
    const c = placeCandidates(q).filter((x) => x !== q);
    assert.equal(c[0], place, `${q} -> ${JSON.stringify(c)}`);
    assert.ok(!c.some((x) => /\b(?:in|the|by|within)$/i.test(x)), JSON.stringify(c));
  }
});

test("a place whose own name holds such a word is kept", () => {
  for (const [q, place] of [["Will it rain in Stow on the Wold tomorrow?", "Stow on the Wold"], ["weather in Barrow in Furness", "Barrow in Furness"], ["rain in Newcastle upon Tyne today?", "Newcastle upon Tyne"]] as const) {
    assert.ok(placeCandidates(q).includes(place), JSON.stringify(placeCandidates(q)));
  }
});

test("the question may qualify the declared place, not replace it", () => {
  assert.equal(qualifiedPlace("Will it rain in Paris, Texas tomorrow?", "Paris"), "Paris, Texas");
  assert.equal(qualifiedPlace("Will it rain in Paris, or not?", "Paris"), null);
  assert.equal(qualifiedPlace("Will it rain there?", "Paris"), null);
});

function stubGeocoder(t: { after: (f: () => void) => void }, answers: Record<string, Array<Record<string, unknown>>>): string[] {
  const real = globalThis.fetch;
  const asked: string[] = [];
  t.after(() => { globalThis.fetch = real; resetGeocodeCache(); });
  resetGeocodeCache();
  globalThis.fetch = (async (url: string | URL) => {
    const q = new URL(String(url)).searchParams.get("q") ?? "";
    asked.push(q);
    return Response.json(answers[q] ?? []);
  }) as typeof globalThis.fetch;
  return asked;
}
const hit = (name: string, lat: number, cls = "boundary"): Array<Record<string, unknown>> => [{ lat: String(lat), lon: "10", display_name: name, class: cls }];

test("the declared location wins over a place in the question", async (t) => {
  const asked = stubGeocoder(t, { Oberwiesenthal: hit("Oberwiesenthal, Saxony, Germany", 50.4), Zinnwald: hit("Zinnwald, Saxony, Germany", 50.7) });
  const place = await resolvePlace("Will it rain in Zinnwald in the next 24 hours? Oberwiesenthal", 3_000, "Oberwiesenthal");
  assert.equal(place?.latitude, 50.4);
  assert.deepEqual(asked, ["Oberwiesenthal"]);
});

test("a declared place that is not found leaves the question to be read", async (t) => {
  stubGeocoder(t, { Zinnwald: hit("Zinnwald, Saxony, Germany", 50.7) });
  assert.equal((await resolvePlace("weather in Zinnwald", 4_000, "Qqqzx"))?.latitude, 50.7);
});

test("a building found by its address is not the place asked for", async (t) => {
  stubGeocoder(t, { "Hobart in the": hit("Protection of the Virgin Mary Orthodox Church, Hobart, Indiana, United States", 41.4, "amenity"),
    "Lambeau Field": hit("Lambeau Field, Green Bay, Wisconsin, United States", 44.5, "amenity"), "12 Main Street": hit("City Bank, 12, Main Street, Galway, Ireland", 53.2, "amenity") });
  assert.equal(await geocode("Hobart in the", 3_000), null);
  assert.equal((await geocode("Lambeau Field", 3_000))?.latitude, 44.5);
  assert.equal((await geocode("12 Main Street", 3_000))?.latitude, 53.2);
});
