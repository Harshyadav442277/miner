import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyRecord, recordedWeather } from "./recorded-weather.mjs";

const row = { STATION: "USW00094728", DATE: "2025-01-01", NAME: "NY CITY CENTRAL PARK",
  TMAX: "10.6", TMAX_ATTRIBUTES: ",,W", TMIN: "3.9", TMIN_ATTRIBUTES: ",,W", PRCP: "0.0", PRCP_ATTRIBUTES: "T,,W,2400" };
test("a trace differs from zero precipitation", () => {
  const result = dailyRecord("New York", row.DATE, [row]);
  assert.equal(result.temp_max_c, 10.6);
  assert.equal(result.precipitation_trace, true);
  assert.equal(result.precipitation_mm, null);
});
test("reject unmatched, duplicate, flagged or inconsistent highs", () => {
  for (const rows of [[], [row, row], [{ ...row, DATE: "2000-01-01" }], [{ ...row, STATION: "other" }],
    [{ ...row, TMAX_ATTRIBUTES: ",X,W" }], [{ ...row, TMAX: "" }], [{ ...row, TMIN: "11" }]]) {
    assert.equal(dailyRecord("New York", row.DATE, rows), null);
  }
});
test("unsupported locations and invalid local dates do not trigger a download", async () => {
  await assert.rejects(recordedWeather("Atlantis", row.DATE));
  await assert.rejects(recordedWeather("Seattle", "2025-02-29"));
  await assert.rejects(recordedWeather("Boston", "2999-12-31"));
});
