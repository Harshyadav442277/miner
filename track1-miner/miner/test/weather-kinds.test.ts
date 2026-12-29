import { test } from "node:test";
import assert from "node:assert/strict";
import { conditionOfSymbols, parseMet } from "../src/metno";
import { kindsAsked, kindsSentence, weatherKinds } from "../src/weather-kinds";
import { metBody, type FixtureHour } from "./weather-fixtures";

const NOON = Date.UTC(2026, 11, 29, 10);
/** The sentence for a window whose hours are `hours`. */
function ask(question: string, hours: FixtureHour[]): string | null {
  const steps = parseMet(metBody(hours.length + 1, NOON, (i) => hours[i] ?? {})).slice(0, -1);
  const mm = Math.round(steps.reduce((a, s) => a + s.precip_mm!, 0) * 10) / 10;
  return kindsSentence(question, "Vardo", "the next 6 hours", conditionOfSymbols(steps.map((s) => s.symbol)), mm, weatherKinds(steps));
}
const rain = { symbol: "lightrain", precip: 0.4, temp: 3 }, snow = { symbol: "lightsnow", precip: 0.3, temp: -2 }, dry = { symbol: "cloudy", precip: 0 }, sleet = { symbol: "sleet", precip: 0.5, temp: 1 };

test("a question naming two kinds of weather is answered for both", () => {
  const over = "for Vardo over the next 6 hours";
  assert.equal(ask("Will it rain or snow in Vardo?", [dry, rain, rain]), `Yes: rain (0.8 mm) is forecast ${over}, but no snow.`);
  assert.equal(ask("Will it snow or rain in Vardo?", [snow, dry]), `Yes: snow (0.3 mm as water) is forecast ${over}, but no rain.`);
  assert.equal(ask("Is rain or snow expected?", [snow, rain]), `Yes: rain (0.4 mm) and snow (0.3 mm as water) are forecast ${over}.`);
  assert.equal(ask("Will it rain or snow?", [dry, dry]), `No: neither rain nor snow is forecast ${over}.`);
  assert.equal(ask("Will there be rain and snow?", [rain]), `Not both: rain (0.4 mm) is forecast ${over}, but no snow.`);
  assert.equal(ask("Will it be foggy or windy?", [{ symbol: "fog", precip: 0, windKmh: 12 }]), `Yes: fog is forecast ${over}, but no strong wind (at most 12 km/h).`);
  assert.equal(ask("Any thunder, rain or snow?", [{ symbol: "rainandthunder", precip: 2, temp: 15 }]), `Yes: thunderstorms and rain (2 mm) are forecast ${over}, but no snow.`);
  assert.equal(ask("Will it be sunny or rainy?", [{ precip: 0 }, { precip: 0 }]), `Yes: mostly clear daytime sky is forecast ${over}, but no rain.`);
  assert.equal(ask("How much rain and snow will Vardo get?", [rain, dry]), `Forecast ${over}: rain (0.4 mm), no snow.`);
  assert.match(ask("Will it rain or snow?", [sleet])!, /^Yes: rain mixed with snow \(0\.5 mm\) and snow mixed with rain \(0\.5 mm\) are/);
});

test("one kind is judged by itself, not by the worst weather of the window", () => {
  assert.match(ask("Will it rain in Vardo?", [snow, rain, rain])!, /^Yes: some rain is forecast .* with 1\.1 mm of precipitation, part of it as snow\./);
  assert.match(ask("Will it rain in Vardo?", [snow])!, /^No: no rain is forecast .*, but snow is, with 0\.3 mm/);
  assert.match(ask("Will it snow in Vardo?", [rain])!, /^No: no snow is forecast .*, but light rain is/);
  assert.match(ask("Do I need an umbrella?", [rain])!, /^Yes: light rain is/);
  for (const q of ["What is the forecast?", "How much snow will fall?", "Will it be windy?", "Will it be cold?"]) assert.equal(ask(q, [rain]), null, q);
  assert.deepEqual(kindsAsked("Is a train to Snowdon delayed?"), []);
});
