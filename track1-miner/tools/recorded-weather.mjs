// Standalone NOAA pilot. Keep separate from the registered manifest pending licence and admission checks.
import { pathToFileURL } from "node:url";

const stations = {
  "new york": ["USW00094728", "America/New_York"],
  "chicago": ["USW00094846", "America/Chicago"],
  "los angeles": ["USW00023174", "America/Los_Angeles"],
  "seattle": ["USW00024233", "America/Los_Angeles"],
  "boston": ["USW00014739", "America/New_York"],
};

export function dailyRecord(location, date, rows) {
  const site = stations[location.trim().toLowerCase()];
  if (!site || !Array.isArray(site) || !Array.isArray(rows)) return null;
  const found = rows.filter(row => row?.STATION === site[0] && row.DATE === date);
  if (found.length !== 1) return null;
  const row = found[0];
  const read = (key, min, max) => {
    const flags = String(row[key + "_ATTRIBUTES"] ?? "").split(",");
    if (flags[1] !== "" || !/^-?\d+(\.\d+)?$/.test(String(row[key]))) return null;
    const value = Number(row[key]);
    return value >= min && value <= max ? value : null;
  };
  const high = read("TMAX", -90, 60), low = read("TMIN", -90, 60), rain = read("PRCP", 0, 2000);
  if (high === null || (low !== null && low > high)) return null;
  const trace = rain !== null && row.PRCP_ATTRIBUTES?.startsWith("T,");
  return { location, date, station: site[0], station_name: row.NAME, temp_max_c: high, temp_min_c: low,
    precipitation_mm: trace ? null : rain, precipitation_trace: trace, condition: null,
    answer: "NOAA recorded a high of " + high + " °C at " + row.NAME + " on " + date + "." };
}

export async function recordedWeather(location, date) {
  const site = stations[location.trim().toLowerCase()];
  if (!Array.isArray(site)) throw Error("Unsupported station. Choose " + Object.keys(stations).join(", "));
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: site[1] }).format(new Date());
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date || date >= today) throw Error("Supply a past local date in YYYY-MM-DD.");
  const url = new URL("https://www.ncei.noaa.gov/access/services/data/v1");
  url.search = new URLSearchParams({ dataset: "daily-summaries", stations: site[0], startDate: date, endDate: date,
    dataTypes: "TMAX,TMIN,PRCP", units: "metric", format: "json", includeAttributes: "true", includeStationName: "true" });
  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw Error("NOAA HTTP " + res.status);
  const result = dailyRecord(location, date, await res.json());
  if (!result) throw Error("No unique usable station high on that date.");
  return { ...result, source: url.href, checked_at: new Date().toISOString() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await recordedWeather(process.argv[2] || "", process.argv[3] || ""))); }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}
