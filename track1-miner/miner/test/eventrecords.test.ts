import { changeAsk, changeOutcome } from "../src/eventfacts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { placeNames, quakeAsk, quakeHits, rateAsk, resolveQuake } from "../src/eventrecords";
import { conditionHolds, restateEvent } from "../src/eventoutcome";
import type { Game } from "../src/scoreboard";

test("an ECB reference rate against a level is read as one", () => {
  assert.deepEqual(rateAsk("An outcome-resolution query for a settled market: the USD/JPY ECB reference rate on 2024-07-02 is below 162.53."),
    { base: "USD", quote: "JPY", date: "2024-07-02", above: false, orEqual: false, level: 162.53 });
  assert.equal(rateAsk("Did USD/JPY trade above 160 in 2024?"), null);
});

test("a quake question is read with its size, place and days", () => {
  const near = quakeAsk("Did the USGS list a quake of magnitude 7 or more east-north-east of Nagqu, China on 22 October 2026 (UTC)?")!;
  assert.deepEqual(near, { minMagnitude: 7, radiusKm: null, place: "Nagqu, China", start: "2026-10-22", end: "2026-10-22" });
  assert.equal(quakeHits(near, [{ properties: { place: "120 km ENE of Nagqu, China" } }, { properties: { place: "Tonga" } }]).length, 1);
  assert.deepEqual(quakeAsk("an earthquake of M6.0 or greater occurs within 300 km of Berlin, Germany between 2025-01-01 and 2025-06-30"),
    { minMagnitude: 6, radiusKm: 300, place: "Berlin, Germany", start: "2025-01-01", end: "2025-06-30" });
  assert.equal(quakeAsk("Will an earthquake hit Tokyo?"), null);
});

test("a clean sheet, avoiding defeat and finishing level are not the same as winning", () => {
  const a = { name: "Sevilla", short: "Sevilla", abbreviation: "SEV", score: 4, winner: true };
  const b = { name: "Racing Santander", short: "Racing", abbreviation: "RAC", score: 1, winner: false };
  const g: Game = { league: "soccer/esp.1", id: "1", date: "2026-12-19T13:00Z", status: "STATUS_FINAL", completed: true, teams: [a, b] };
  assert.equal(conditionHolds("Did Sevilla keep a clean sheet vs Racing Santander?", g, a, a), false);
  assert.equal(conditionHolds("Sevilla avoids defeat in this match at full time?", g, a, null), true);
  assert.equal(conditionHolds("Did Sevilla vs Racing Santander finish level (90m FT)?", g, a, a), false);
  assert.equal(conditionHolds("Did Racing Santander lose?", g, b, a), true);
});

test("an election outcome to resolve is asked as who won", () => {
  assert.equal(restateEvent("Resolve the UK General Election outcome held on July 4, 2024."), "Who won the 2024 UK General Election?");
});

test("a quake elsewhere in the same country leaves a town question open; none at all settles it", async () => {
  const real = globalThis.fetch;
  const asked = async (places: string[]) => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ features: places.map((place) => ({ properties: { mag: 7, place, time: 0 } })) }))) as typeof fetch;
    return (await resolveQuake("Did the USGS list a quake of magnitude 7 or more north of Naqu, China on 22 October 2026 (UTC)?", new Date("2026-12-26T00:00:00Z")))?.outcome ?? null;
  };
  try {
    assert.equal(await asked(["192 km ENE of Nagqu, China"]), null);
    assert.equal(await asked(["Tonga"]), "No");
  } finally { globalThis.fetch = real; }
});

test("a quake asked in plain words is read", () => {
  const japan = { minMagnitude: 7, radiusKm: null, place: "Japan", start: "2024-01-01", end: "2024-01-31", loose: true };
  assert.deepEqual(quakeAsk("A magnitude 7 or greater earthquake struck Japan in January 2024."), japan);
  assert.deepEqual(quakeAsk("USGS records a magnitude 7 or greater earthquake in Japan between 1 January 2024 and 31 January 2024."), japan);
  assert.deepEqual(quakeAsk("Did a magnitude 7.5 earthquake hit Japan on January 1, 2024?"),
    { minMagnitude: 7.3, named: 7.5, radiusKm: null, place: "Japan", start: "2024-01-01", end: "2024-01-01", loose: true });
  assert.equal(quakeAsk("Was there an earthquake of at least magnitude 6 in Taiwan in 2024?")!.minMagnitude, 6);
  assert.equal(quakeAsk("An earthquake of magnitude 5 or less hit Japan in 2024."), null);
});

test("a place is matched as whole words", () => {
  assert.equal(placeNames("12 km S of Bucharest, Romania", "Oman"), false);
  assert.equal(placeNames("10 km N of Raton, New Mexico", "Mexico"), false);
  assert.equal(placeNames("Somalia", "Mali"), false);
  assert.equal(placeNames("2024 Noto Peninsula, Japan Earthquake", "Japan"), true);
});

test("a plain question is never answered No while other quakes of that size are listed", async () => {
  const real = globalThis.fetch;
  const asked = async (places: string[]) => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ features: places.map((place) => ({ properties: { mag: 7.8, place, time: 0 } })) }))) as typeof fetch;
    return (await resolveQuake("Did a magnitude 7 or greater earthquake hit Turkey in February 2023?", new Date("2026-12-31T00:00:00Z")))!;
  };
  try {
    const miss = await asked(["Kahramanmaras earthquake sequence"]);
    assert.equal(miss.outcome, null);
    assert.match(miss.reason, /Kahramanmaras/);
    assert.equal((await asked(["Pazarcik, Turkey"])).outcome, "Yes");
    assert.equal((await asked([])).outcome, "No");
  } finally { globalThis.fetch = real; }
});

test("one named magnitude: close is Yes, a larger quake is never No", async () => {
  const real = globalThis.fetch;
  const asked = async (mags: number[]) => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ features: mags.map((mag) => ({ properties: { mag, place: "Noto Peninsula, Japan", time: 0 } })) }))) as typeof fetch;
    return (await resolveQuake("Was there a magnitude 7 earthquake in Japan in January 2024?", new Date("2026-12-31T00:00:00Z")))!;
  };
  try {
    const big = await asked([7.5]);
    assert.equal(big.outcome, null);
    assert.match(big.reason, /magnitude 7\.5 quake/);
    assert.equal((await asked([7.5, 6.9])).outcome, "Yes");
    assert.equal((await asked([])).outcome, "No");
  } finally { globalThis.fetch = real; }
});

test("an ECB decision asked by its day is read from the change that takes effect after it", () => {
  const rows = [{ date: "2026-12-23", dfr: 2.75, mro: 2.9 }, { date: "2026-09-16", dfr: 2.5, mro: 2.65 }, { date: "2024-06-12", dfr: 3.75, mro: 4.25 }, { date: "2023-09-20", dfr: 4, mro: 4.5 }];
  const ask = (q: string) => changeOutcome(changeAsk(q)!, rows, "2026-12-31");
  assert.equal(ask("Did the ECB raise its deposit facility rate on 17 December 2026?")!.yes, true);
  assert.equal(ask("Did the ECB cut its deposit facility rate on 6 June 2024?")!.yes, true);
  assert.equal(ask("Did the ECB raise its deposit facility rate on 5 November 2026?")!.yes, false);
  assert.equal(ask("Did the ECB raise its deposit rate by 50 basis points on 17 December 2026?")!.yes, false);
  assert.equal(changeOutcome(changeAsk("Did the ECB raise rates on 30 December 2026?")!, rows, "2026-12-31"), null);
  assert.equal(changeAsk("Did the ECB not raise rates on 17 December 2026?"), null);
});

test("a day that is not the decision is not given a later change", () => {
  const rows = [{ date: "2026-12-23", dfr: 2.75, mro: 2.9 }, { date: "2026-09-16", dfr: 2.5, mro: 2.65 }];
  for (const day of ["14 December 2026", "18 December 2026", "19 December 2026"]) {
    assert.equal(changeOutcome(changeAsk(`Did the ECB raise its deposit rate on ${day}?`)!, rows, "2026-12-31"), null, day);
  }
  assert.equal(changeOutcome(changeAsk("Did the ECB raise its deposit rate on 23 December 2026?")!, rows, "2026-12-31")!.yes, true);
});
