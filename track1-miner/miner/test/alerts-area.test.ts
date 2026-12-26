// A whole state was cleared from a read of the one point in its middle (production, 2026-12-26).
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertAnswer, officialAlertAnswer, officialAlerts, withOfficialAlerts, wholeArea, alertsFor, hazardSentence } from "../src/alertcheck";
import type { StormResult } from "../src/storm";

const point = (location: string): StormResult => ({ location, latitude: 31.2, longitude: -98.5, verdict: "none", risk_score: 0.11, confidence: 1,
  reason: `No storm conditions are forecast for ${location.split(",")[0]} over the next 48 hours. Overall risk: 0.11 on a scale of 0 to 1, graded none. This grade is computed from the forecast; it is not an official weather warning.` } as StormResult);
const texas = point("Texas, United States");
const feature = (event: string, severity = "Severe") => ({ properties: { event, severity } });

function serve(t: import("node:test").TestContext, body: unknown, status = 200): string[] {
  const real = globalThis.fetch, asked: string[] = [];
  globalThis.fetch = (async (input: unknown) => { asked.push(String(input)); return new Response(JSON.stringify(body), { status }); }) as typeof fetch;
  t.after(() => { globalThis.fetch = real; });
  return asked;
}

test("a state is read as an area and answered for its parts", async (t) => {
  const asked = serve(t, { features: [feature("Dense Fog Advisory", "Minor"), feature("High Wind Warning"), feature("High Wind Warning")] });
  const a = await officialAlertAnswer(texas, "Is there an active storm alert or severe weather warning for Texas right now?");
  assert.match(asked[0]!, /alerts\/active\?area=TX$/);
  assert.match(a!.reason, /^Yes: the U\.S\. National Weather Service has 3 active alerts covering parts of Texas: High Wind Warning \(2\), Dense Fog Advisory\./);
  assert.equal(a!.verdict, "moderate");
  const s = withOfficialAlerts(texas, await alertsFor(texas));
  assert.match(s.reason, /^The U\.S\. National Weather Service has 3 active alerts covering parts of Texas/);
  assert.match(s.reason, /forecast at one point in Texas over the next 48 hours/);
  assert.equal(s.verdict, "moderate");
  assert.equal(s.risk_score, 0.4);
});

test("a state with no alert is said to have none anywhere", async (t) => {
  serve(t, { features: [] });
  const a = await officialAlertAnswer(point("Vermont, United States"), "Any weather warnings in Vermont?");
  assert.match(a!.reason, /^No active U\.S\. National Weather Service alert is listed anywhere in Vermont\./);
  assert.match(withOfficialAlerts(point("Vermont, United States"), []).reason, /^No active .* anywhere in Vermont\. No storm conditions are forecast at one point in Vermont/);
});

test("a named hazard is looked for across the whole state", async (t) => {
  serve(t, { features: [feature("Tornado Warning", "Extreme")] });
  assert.match((await officialAlertAnswer(texas, "Is there a tornado warning in Texas?"))!.reason, /^Yes: a Tornado Warning is active for parts of Texas\./);
  assert.equal((await officialAlertAnswer(texas, "Is there a blizzard warning in Texas?"))!.verdict, "none");
  assert.match((await officialAlertAnswer(texas, "Is there a blizzard warning in Texas?"))!.reason, /^No: .*no active blizzard warning anywhere in Texas\..*Tornado Warning/);
  assert.equal(hazardSentence("Is there a tornado warning?", "Chennai, Tamil Nadu, India", []), null);
});

test("a body without a list, or with entries none of which reads, is not an empty feed", async (t) => {
  serve(t, { title: "maintenance" });
  assert.equal(await officialAlerts(40, -75), null);
  const a = await officialAlertAnswer(texas, "Any warnings for Texas?");
  assert.equal(a!.verdict, "unknown");
  assert.match(a!.reason, /could not be read/);
});

test("unparseable features are not an empty feed", async (t) => {
  serve(t, { features: [{ properties: {} }, null] });
  assert.equal(await officialAlerts(40, -75), null);
});

test("an outage for a state is stated, and the middle point is not read instead", async (t) => {
  const asked = serve(t, {}, 503);
  const a = await officialAlertAnswer(texas, "Any warnings for Texas?");
  assert.deepEqual([a!.verdict, a!.confidence], ["unknown", 0]);
  assert.ok(asked.every((u) => u.includes("area=TX")));
  const s = withOfficialAlerts(texas, null);
  assert.equal(s.verdict, "unknown");
  assert.match(s.reason, /^The U\.S\. National Weather Service alerts for Texas could not be read/);
});

test("coordinates and cities are points, states and the country are not", () => {
  assert.equal(wholeArea("Austin, Texas, United States"), null);
  assert.equal(wholeArea("Texas, United States", "31.0,-99.0"), null);
  assert.equal(wholeArea("Georgia"), null);
  assert.equal(wholeArea("California, United States")?.code, "CA");
  assert.equal(wholeArea("United States")?.code, null);
});

test("outside the United States nobody is said to have issued nothing", () => {
  const r = alertAnswer(point("Paris, Île-de-France, France"));
  assert.match(r.reason, /^No alert-level conditions are in the forecast for Paris[^.]*, and no warning service was read for it, so whether a warning is in force there is not known\./);
  assert.doesNotMatch(r.reason, /There is no active/);
});
