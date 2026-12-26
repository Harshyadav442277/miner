/**
 * WEATHER_CHECK's dominant routed question.
 *
 * "Is there an active storm alert or severe weather warning for <place> right
 * now?" is 21 of the 33 routed WEATHER_CHECK questions. `/weather-forecast`
 * answered it with a 24-hour temperature range that never said whether an alert
 * was in effect. At epoch 325 we were rank 6 in this intent at 0.0155 while the
 * field has crossed to 0.9996.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertAnswer, asksAlert, officialAlertAnswer } from "../src/alertcheck";
import { checkStorm } from "../src/storm";
import type { StormResult } from "../src/storm";

const ROUTED = "Is there an active storm alert or severe weather warning for Chennai right now?";

test("the routed alert question is recognised", () => {
  assert.equal(asksAlert(ROUTED), true);
  assert.equal(asksAlert("Is there a severe weather warning for Manila?"), true);
  assert.equal(asksAlert("any weather advisory for Tokyo?"), true);
});

/**
 * The sibling intent shares this endpoint. Measured 2026-09-12: none of the 45
 * routed WEATHER_FORECAST questions contains these words, and none may be
 * diverted off the forecast path.
 */
test("a forecast question is never diverted to the alert path", () => {
  for (const q of [
    "What is the 24-hour weather forecast for Miami, Florida starting today?",
    "What's the 3-day forecast for Miami, FL?",
    "What is the current temperature in Cairo?",
    "Will Riyadh reach 40°C today?",
  ]) {
    assert.equal(asksAlert(q), false, `diverted: ${q}`);
  }
});

const base: StormResult = {
  location: "Chennai, Tamil Nadu, India",
  verdict: "none",
  valid_at: null,
  wind_direction: "south",
  risk_score: 0.18,
  max_wind_gust_kmh: 28.8,
  max_wind_speed_kmh: 11,
  max_precipitation_mm: 0,
  thunderstorm: false,
  window_hours: 24,
  peak_at: null,
  latitude: 13.08,
  longitude: 80.27,
} as StormResult;

test("the answer opens with the answer, not with a temperature range", () => {
  const none = alertAnswer(base);
  assert.match(none.reason, /^No alert-level conditions are in the forecast/);
  const high = alertAnswer({ ...base, verdict: "high", risk_score: 0.82 });
  assert.match(high.reason, /^Yes\. Alert-level weather is affecting/);
  const mid = alertAnswer({ ...base, verdict: "moderate", risk_score: 0.5 });
  assert.match(mid.reason, /elevated but below alert level/);
});

/**
 * We read a forecast API, not a national agency's warning feed. Claiming an
 * authority has issued nothing is a statement we cannot support, so it is never
 * made — the answer describes conditions and says which it is.
 */
test("no answer claims an authority has issued nothing", () => {
  for (const v of ["none", "low", "moderate", "high", "severe"] as const) {
    const r = alertAnswer({ ...base, verdict: v });
    assert.match(r.reason, /rather than from a national weather agency's warning feed/);
    assert.doesNotMatch(r.reason, /no warning has been issued/i);
    assert.doesNotMatch(r.reason, /authorities have not/i);
  }
});

test("a U.S. point can use the official active-alert feed when available", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    assert.match(String(input), /api\.weather\.gov\/alerts\/active\?point=40,-75/);
    return new Response(JSON.stringify({ features: [{ properties: { event: "Severe Thunderstorm Warning", headline: "Severe thunderstorms expected" } }] }), { status: 200 });
  }) as unknown as typeof globalThis.fetch;
  try {
    const r = await officialAlertAnswer({
      location: "Philadelphia", latitude: 40, longitude: -75, verdict: "none", valid_at: null,
      wind_direction: null, risk_score: 0, max_wind_gust_kmh: null, max_wind_speed_kmh: null,
      max_precipitation_mm: null, thunderstorm: false, window_hours: 1, peak_at: null,
      confidence: 0.9, reason: "forecast", checked_at: new Date().toISOString(),
    });
    assert.equal(r?.verdict, "severe");
    assert.match(r?.reason ?? "", /official weather\.gov active-alert feed/);
  } finally {
    globalThis.fetch = original;
  }
});

/** A source failure is not an all-clear. */
test("an unreadable forecast is not reported as no alert", () => {
  const r = alertAnswer({ ...base, verdict: "unknown" });
  assert.equal(r.confidence, 0);
  assert.doesNotMatch(r.reason, /^No\./);
  assert.match(r.reason, /source failure rather than an all-clear/);
});

test("the routed question is answered end to end (live)", async () => {
  const storm = await checkStorm(ROUTED);
  if (storm.verdict === "unknown") return;
  const r = alertAnswer(storm);
  assert.match(r.reason, /Chennai/);
  // The graded risk must be the same one STORM_ALERT publishes for that place.
  assert.match(r.reason, new RegExp(`graded ${storm.verdict}`));
  assert.ok(r.reason.length > 80);
});

test("a storm-risk answer is raised to an active official warning, never lowered, and advisories stay advisories", async () => {
  const { withOfficialAlerts, alertGrade } = await import("../src/alertcheck");
  const calm = { ...base, location: "Monument, Colorado, United States", verdict: "none", risk_score: 0.17,
    reason: "No storm conditions are forecast for Monument over the next 48 hours. Overall risk: 0.17 on a scale of 0 to 1, graded none. This grade is computed from the forecast; it is not an official weather warning. Wind speed: 25.9 km/h." } as StormResult;
  const warn = [{ event: "Winter Storm Warning", severity: "Severe", headline: "Winter Storm Warning issued", ends: "2026-12-06T17:00:00-07:00" }];
  const r = withOfficialAlerts(calm, warn);
  assert.match(r.reason, /^The U\.S\. National Weather Service has an active Winter Storm Warning for Monument, Colorado, United States until 2026-12-06T17:00/);
  assert.equal(r.verdict, "high");
  assert.ok(r.risk_score >= 0.65);
  assert.doesNotMatch(r.reason, /No storm conditions are forecast|not an official weather warning/);
  assert.match(r.reason, /Overall risk: 0\.65 on a scale of 0 to 1, graded high\./, "the stated risk is the raised one");
  // never lowered
  assert.equal(withOfficialAlerts({ ...calm, verdict: "severe", risk_score: 0.9 }, [{ event: "Dense Fog Advisory", severity: "Minor", headline: null, ends: null }]).risk_score, 0.9);
  assert.equal(alertGrade({ event: "Dense Fog Advisory", severity: "Minor", headline: null, ends: null }), "low");
  assert.equal(alertGrade({ event: "Tornado Warning", severity: "Extreme", headline: null, ends: null }), "severe");
  // A read that lists nothing is said first; the grade is not moved.
  const quiet = withOfficialAlerts(calm, []);
  assert.match(quiet.reason, /^No active U\.S\. National Weather Service alert is listed for Monument, Colorado, United States; no storm conditions/);
  assert.equal(quiet.verdict, calm.verdict);
  assert.equal(quiet.risk_score, calm.risk_score);
  assert.equal(withOfficialAlerts(calm, null), calm);
});

test("an advisory-only point is not called a severe weather warning", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ features: [{ properties: { event: "Dense Fog Advisory", severity: "Minor", headline: "Dense Fog Advisory issued" } }] }), { status: 200 })) as unknown as typeof globalThis.fetch;
  try {
    const r = await officialAlertAnswer({ ...base, location: "Lucedale, Mississippi", latitude: 30.9, longitude: -88.6 });
    assert.equal(r?.verdict, "moderate");
    assert.match(r?.reason ?? "", /an advisory, below a watch or warning/);
  } finally {
    globalThis.fetch = original;
  }
});
