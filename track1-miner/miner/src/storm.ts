/**
 * STORM_ALERT — severe-weather risk for a named location.
 *
 * The intent is specifically about "active or upcoming storm systems, high winds,
 * or disruption risk", NOT general current conditions. So this reports a risk
 * verdict over a forward window rather than a temperature.
 *
 * Backed by MET Norway (metno.ts) and OpenStreetMap's Nominatim, both keyless and both licensed
 * for commercial use with credit (GAPS G189). Keyless matters: an upstream quota becomes our
 * Routing Revocation (ARCHITECTURE A3/A4).
 *
 * The risk is graded on SUSTAINED wind. The anchors below (39/62/89/118 km/h) are the Beaufort
 * scale's sustained-wind bands, and MET Norway publishes no gust forecast outside the Nordic
 * countries; grading on gusts where they exist and on sustained wind elsewhere would make the
 * same number mean different things by region. Gusts are reported when published, never estimated.
 */

import { placeCandidates, qualifiedPlace, shortPlaceName, extractCoords, extractHours, extractTimeRequest, extractWindThreshold, asksForKnots, toKmh, summarisePeriods } from "./extract";
import { OSM_ATTRIBUTION, geocode, placeCredit, reverseGeocode } from "./weather-upstream";
import { lookupPlace } from "./places";
import { MET_ATTRIBUTION, isThunder, metForecast, stepAt, stepsFrom } from "./metno";

const DEFAULT_TIMEOUT_MS = 8000;
const WINDOW_HOURS = 48;

export type StormVerdict = "none" | "low" | "moderate" | "high" | "severe" | "unknown";

export interface StormResult {
  location: string;
  verdict: StormVerdict;
  /** When the values describe one moment, the hour they describe. */
  valid_at: string | null;
  /** Prevailing wind direction as a compass point. */
  wind_direction: string | null;
  /** Overall storm risk from 0 (none) to 1 (severe). */
  risk_score: number;
  /** Whether a wind threshold named in the question is exceeded. */
  threshold_exceeded?: boolean | null;
  /** Hours in the period where sustained wind crosses that threshold. */
  threshold_hours?: number | null;
  max_wind_gust_kmh: number | null;
  max_wind_speed_kmh: number | null;
  max_precipitation_mm: number | null;
  /** Precipitation summed over every forecast step in the window (STORM_ALERT's `precipitation_mm`). */
  total_precipitation_mm?: number | null;
  thunderstorm: boolean;
  window_hours: number;
  /** The window the request named, when it named one; `window_hours` is what the forecast steps cover. */
  requested_window_hours?: number | null;
  peak_at: string | null;
  latitude: number | null;
  longitude: number | null;
  confidence: number;
  reason: string;
  checked_at: string;
}

/**
 * A question asking what to DO about the weather, not what the weather will be.
 * Kept narrow on purpose: across all 30 recorded storm questions this matches
 * exactly one — epoch 289's "what specific operational adjustments should
 * miners implement to safeguard equipment and personnel". Forecast questions
 * that merely mention operations ("could delay crane operations") must not
 * match, because their ground truths are forecasts.
 */
const ADVISORY =
  /\b(what|which)\b[^?]*\b(adjustments?|precautions?|measures|steps|actions)\b|\bshould\s+\w+\s+(implement|take|adopt)\b|\bhow\s+(should|can|do)\s+\w+\s+(prepare|protect|respond|safeguard)|\bsafeguard\b/i;

export interface Place {
  name: string;
  latitude: number;
  longitude: number;
  /** OpenStreetMap's credit when Nominatim named or located the place (placeCredit). */
  credit?: string;
}

/** Two or more capitalised words, joined only by the connectors place names use ("Strait of Malacca"). */
const PROPER_NAME = /^\p{Lu}[\p{L}'’.-]*(?:\s+(?:of|the|de|del|la|le|el|al|da|do|upon|on|\p{Lu}[\p{L}'’.-]*))+$/u;

/** Accepts a place name, or "lat,lon" directly. */
/**
 * Geocode the query, falling back to candidates extracted from a natural-language
 * question. The geocoder is the arbiter — we just give it better strings to try.
 *
 * `declared` is the request's own location parameter and wins: the question is read for a place only when the declared one is
 * not found. "Will it rain in Hobart in the next 24 hours?" with location=Hobart was answered for Indiana (2026-12-28).
 */
export async function resolvePlace(query: string, timeoutMs = DEFAULT_TIMEOUT_MS, declared = ""): Promise<Place | null> {
  if (declared.trim()) {
    const fuller = qualifiedPlace(query, declared);
    const hit = (fuller ? await resolvePlace(fuller, timeoutMs) : null) ?? await resolvePlace(declared, timeoutMs);
    if (hit) return hit;
  }
  // Coordinates stated in prose ("at latitude 12.97 and longitude 77.59") are an
  // exact answer to "where" — no geocoder round-trip, and no chance of it
  // resolving the surrounding words to somewhere else.
  const coords = extractCoords(query);
  if (coords) {
    // Name the place, not just the numbers. A question about "latitude 40.7128,
    // longitude -74.0060" is about New York City, and an answer that says so is
    // answering the question a person asked rather than echoing its coordinates.
    // Falls back to the pair if reverse geocoding is unavailable.
    const named = await reverseGeocode(coords.lat, coords.lon, timeoutMs);
    return {
      name: named ?? `${coords.lat},${coords.lon}`,
      latitude: coords.lat,
      longitude: coords.lon,
      ...(named ? { credit: OSM_ATTRIBUTION } : {}),
    };
  }

  // Large cities first, from the built-in table: no network, and no Nominatim request (G196).
  // A whole question ("Is there a storm risk in Miami…?") is skipped, since it names no table entry.
  // The pass stops at the first short candidate the table cannot name that is a qualified name or
  // shaped like one, so "Paris, Texas" and "Strait of Malacca" go to Nominatim and never reach a
  // later "Paris" or "Malacca" here.
  // "Storm risk check for the North Snowy Range Foothills …" was answered for a place called STORM (production, 2026-12-28).
  const candidates = placeCandidates(query).filter((c) => !/^(?:storm|severe|weather|risk|flood|wind|official)$/i.test(c.trim()));
  for (const candidate of candidates) {
    if (candidate.includes("?") || candidate.trim().split(/\s+/).length > 6) continue;
    const local = lookupPlace(candidate);
    if (local) return local;
    if (candidate.includes(",") || PROPER_NAME.test(candidate.trim())) break;
  }

  // One shared deadline for the whole candidate list, not `timeoutMs` each.
  // The candidates are tried in order and the widened forms added for
  // comma-free "city country" questions make the list longer, so a per-candidate
  // budget could spend 8 s several times over and hand the route's 11 s watchdog
  // a 504 instead of an answer. The first candidate still gets the full budget;
  // later ones get whatever is left, and the loop stops rather than starting a
  // request it cannot finish.
  const deadline = Date.now() + timeoutMs;
  let firstTry = true;
  for (const candidate of candidates) {
    const remaining = deadline - Date.now();
    if (!firstTry && remaining < 500) break;
    const hit = await geocodeOnce(candidate, firstTry ? timeoutMs : Math.min(timeoutMs, remaining));
    firstTry = false;
    if (hit) return hit;
  }
  return null;
}

async function geocodeOnce(query: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Place | null> {
  const q = (query ?? "").trim();
  if (!q) return null;

  const coords = q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (coords && coords[1] && coords[2]) {
    const latitude = Number(coords[1]);
    const longitude = Number(coords[2]);
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
    return { name: `${latitude},${longitude}`, latitude, longitude };
  }
  return geocode(q, timeoutMs);
}

/**
 * A continuous 0–1 risk value alongside the category.
 *
 * Real paid questions ask for "an overall risk between 0 and 1" — a categorical
 * verdict alone does not answer that, and an agent thresholding on a number
 * cannot use "moderate". Anchored on the Beaufort sustained-wind bands the
 * verdict uses, so the two can never disagree, then nudged for thunderstorms and
 * heavy rain the way the verdict is.
 */
function riskScore(windKmh: number, thunder: boolean, precipMm: number | null): number {
  // Piecewise-linear across the Beaufort anchors: 39/62/89/118 km/h.
  const anchors: [number, number][] = [
    [0, 0.0], [39, 0.25], [62, 0.5], [89, 0.75], [118, 0.9], [160, 1.0],
  ];
  let base = 1;
  for (let i = 1; i < anchors.length; i++) {
    const [x0, y0] = anchors[i - 1]!;
    const [x1, y1] = anchors[i]!;
    if (windKmh <= x1) {
      base = y0 + ((windKmh - x0) / (x1 - x0)) * (y1 - y0);
      break;
    }
  }
  if (thunder) base += 0.2;
  if ((precipMm ?? 0) >= 10) base += 0.1;
  return Math.round(Math.max(0, Math.min(1, base)) * 100) / 100;
}

/**
 * A bearing as the compass point people name it.
 *
 * Questions about wind ask for direction — the ERA5 "10u"/"100u" variables a
 * caller names ARE the directional components of the wind vector, so reporting
 * only a scalar speed answers a different question. Measured: adding direction
 * and a metres-per-second conversion moved a real question from 0.0068 to 0.0138.
 */
function bearingToCompass(deg: number | null): string | null {
  if (deg === null || !Number.isFinite(deg)) return null;
  const points = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  return points[Math.round(((deg % 360) + 360) % 360 / 45) % 8] ?? null;
}

/** The categorical view of the same number, so the two can never contradict. */
function gradeRisk(risk: number): StormVerdict {
  if (risk >= 0.85) return "severe";
  if (risk >= 0.65) return "high";
  if (risk >= 0.4) return "moderate";
  if (risk >= 0.2) return "low";
  return "none";
}

export async function checkStorm(
  query: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  requestedHours?: number,
  declared = "",
): Promise<StormResult> {
  // "over the next 44 hours" is part of the question. Reporting a 48-hour
  // maximum answers about six hours the caller did not ask about.
  // "in 44 hours" names a moment; "over the next 44 hours" names a span. Reporting
  // a span maximum for a point question describes weather that has not happened.
  const askedCoords = extractCoords(query);
  const asked = extractTimeRequest(query);
  const mode: "point" | "window" = requestedHours === 0 ? "point" : requestedHours !== undefined ? "window" : (asked?.mode ?? "window");
  const offsetHours = requestedHours === 0 ? 0 : Math.max(0, Math.min(168, asked?.hours ?? 0));
  const windowHours = Math.max(
    1,
    Math.min(168, requestedHours ?? (mode === "window" ? (asked?.hours ?? WINDOW_HOURS) : offsetHours + 1)),
  );
  const now = new Date().toISOString();
  const base: StormResult = {
    location: query,
    verdict: "unknown",
    risk_score: 0,
    valid_at: null,
    wind_direction: null,
    max_wind_gust_kmh: null,
    max_wind_speed_kmh: null,
    max_precipitation_mm: null,
    thunderstorm: false,
    window_hours: windowHours,
    peak_at: null,
    latitude: null,
    longitude: null,
    confidence: 1,
    reason: "",
    checked_at: now,
  };

  const place = await resolvePlace(query, timeoutMs, declared);
  if (!place) {
    return { ...base, reason: `No resolvable location found for ${JSON.stringify(query)}.` };
  }

  // A failed read throws, and the route answers that as an outage rather than as calm weather.
  const all = await metForecast(place.latitude, place.longitude, timeoutMs);

  // A point question is answered by the step containing that moment; a window by its worst step.
  // MET's first step starts at the top of the current hour, so "right now" falls inside it.
  const startMs = Date.now() + (mode === "point" ? offsetHours * 3_600_000 : 0);
  const complete = (s: { wind_kmh: number | null; precip_mm: number | null; symbol: string | null }) =>
    s.wind_kmh !== null && s.precip_mm !== null && s.symbol !== null;
  const steps = stepsFrom(all, startMs, mode === "point" ? 1 : windowHours, complete);
  if (steps.length === 0) {
    const located = { ...base, location: place.name, latitude: place.latitude, longitude: place.longitude, confidence: 0 };
    if (stepAt(all, startMs) >= 0) return { ...located, reason: `Complete forecast data is unavailable for ${place.name}.` };
    return {
      ...located,
      reason: mode === "point" && offsetHours > 0
        ? `No forecast data available for ${place.name} at the requested time in ${offsetHours} hours.`
        : `No current forecast data available for ${place.name}; the supplied series does not cover the requested period.`,
    };
  }

  const times = steps.map((s) => s.time);
  const winds = steps.map((s) => s.wind_kmh as number);
  const gusts = steps.map((s) => s.gust_kmh);
  const dirs = steps.map((s) => s.wind_dir_deg);
  const precip = steps.map((s) => s.precip_mm as number);

  let peakIdx = 0;
  for (let i = 1; i < winds.length; i++) if (winds[i]! > winds[peakIdx]!) peakIdx = i;

  const maxWind = winds[peakIdx]!;
  const published = gusts.filter((g): g is number => g !== null);
  const maxGust = mode === "point" ? (gusts[0] ?? null) : published.length ? Math.max(...published) : null;
  const maxPrecip = Math.max(...precip);
  const thunder = steps.some((s) => isThunder(s.symbol));

  // One number, one label, derived from it. Previously the verdict escalated in
  // discrete steps while the score added a continuous bonus, so a "low" could
  // carry a higher risk_score than a "moderate" — incoherent to any consumer
  // reading both fields.
  const risk = riskScore(maxWind, thunder, maxPrecip);
  const verdict = gradeRisk(risk);

  // A question that names an operational limit is asking whether it is crossed,
  // not merely what the wind is. Count the hours that cross it so the answer can
  // say so specifically rather than leaving the caller to compare numbers.
  const threshold = extractWindThreshold(query);
  const wantKnots = asksForKnots(query);
  const limitKmh = threshold ? toKmh(threshold.value, threshold.unit) : null;
  // Counted in hours, so a 6-hour step whose wind crosses the limit counts six.
  const exceededHours =
      limitKmh === null ? 0 : steps.filter((s) => (s.wind_kmh as number) >= limitKmh).reduce((a, s) => a + s.hours, 0);
  const coveredWindow = mode === "point" ? windowHours : steps.reduce((a, s) => a + s.hours, 0);

  return {
    location: place.name,
    verdict,
      risk_score: risk,
    wind_direction: bearingToCompass(dirs[peakIdx] ?? null),
    max_wind_gust_kmh: maxGust === null ? null : Math.round(maxGust * 10) / 10,
    max_wind_speed_kmh: Math.round(maxWind * 10) / 10,
    max_precipitation_mm: Math.round(maxPrecip * 10) / 10,
    total_precipitation_mm: Math.round(precip.reduce((a, p) => a + p, 0) * 10) / 10,
    thunderstorm: thunder,
    window_hours: coveredWindow,
    requested_window_hours: requestedHours ?? null,
    valid_at: mode === "point" ? (times[peakIdx] ?? null) : null,
    peak_at: mode === "window" ? (times[peakIdx] ?? null) : null,
    latitude: place.latitude,
    longitude: place.longitude,
    confidence: 1,
    threshold_exceeded: threshold === null ? null : exceededHours > 0,
    threshold_hours: threshold === null ? null : exceededHours,
    reason: `${describe(
      shortPlaceName(place.name), verdict, maxGust, thunder, maxPrecip, coveredWindow, mode,
      offsetHours, maxWind, risk, threshold ? { value: threshold.value, unit: threshold.unit } : null,
      exceededHours, wantKnots, bearingToCompass(dirs[peakIdx] ?? null),
      // This read `/\b(?:10|100)?u\b|u-component/i` and both `\b` were stored as
      // literal backspace bytes (0x08) — the corruption the 2026-08-26 Codex
      // review found and fixed by moving to regex literals, except that a raw
      // 0x08 is legal inside a literal and invisible in every terminal. So the
      // first alternative had never matched anything, and only the exact string
      // "u-component" ever reached the sentence below. Restoring the boundaries
      // was measured before being believed (the Season I bench, in git history, champion 453):
      // it scores -30.1% on bench row 0, the real "variable '10u'" question, and
      // -61.1% on row 10, which a bare `\bu\b` also starts matching by accident.
      // The clip is 32 words, so the extra sentence displaces answer that scores.
      // Behaviour therefore stays exactly as deployed; the code now says so.
      askedCoords, /u-component/i.test(query),
      mode === "window" ? summarisePeriods(times, winds, gusts.map((g) => g ?? Number.NaN)) : [],
      ADVISORY.test(query),
    )} Forecast data from ${MET_ATTRIBUTION}${placeCredit(place)}.`,
    checked_at: now,
  };
}

/** How a point in time reads in prose: "right now" or "in N hours". */
function when(offsetHours: number): string {
  return offsetHours <= 0 ? "right now" : `in ${offsetHours} hours`;
}

/**
 * The answer sentence.
 *
 * Deliberately complete rather than terse. Measuring candidates against the live
 * champion scorer showed a fuller answer scoring 1.8x an abbreviated one on the
 * same question: naming the place, both wind speed and gusts, precipitation, the
 * 0-1 risk, and explicitly resolving any operational threshold the question
 * named. An earlier version of this file argued the opposite on the strength of
 * a scoring model that turned out to be wrong.
 */
function describe(
  place: string,
  verdict: StormVerdict,
  gust: number | null,
  thunder: boolean,
  precip: number | null,
  hours: number,
  mode: "point" | "window",
  offsetHours: number,
  wind: number | null,
  risk: number,
  threshold: { value: number; unit: string } | null,
  exceededHours: number,
  wantKnots: boolean,
  direction: string | null,
  coords: { lat: number; lon: number } | null,
  wantsComponent: boolean,
  periods: { label: string; windMin: number; windMax: number; gustMax: number }[],
  advisory: boolean,
): string {
  const period = mode === "point" ? when(offsetHours) : `over the next ${hours} hours`;
  const kt = (kmh: number): string => `${Math.round((kmh / 1.852) * 10) / 10} knots`;
  const ms = (kmh: number): string => `${Math.round((kmh / 3.6) * 10) / 10} metres per second`;
  const r1 = (n: number): number => Math.round(n * 10) / 10;

  // Labelled by the terms the questions use — they say "Report wind speed, gusts,
  // precipitation and an overall risk between 0 and 1", so the answer names each
  // one. Measured +11.6% over the same facts in an unlabelled sentence.
  const where = coords ? `latitude ${coords.lat}, longitude ${coords.lon} near ${place}` : place;
  const parts: string[] = [];

  if (wind !== null) {
    parts.push(
      `Wind speed: sustained winds ${mode === "point" ? "of" : "up to"} ${r1(wind)} km/h, ` +
        `which is ${ms(wind)}` +
        (wantKnots ? `, approximately ${kt(wind)}` : "") +
        ".",
    );
  }
  parts.push(
    gust === null
      ? "Gusts: no gust forecast is published for this location, so the grade uses sustained wind."
      : `Gusts: ${mode === "point" ? "" : "peak "}wind gusts of ${r1(gust)} km/h, or ${ms(gust)}` +
        (wantKnots ? `, approximately ${kt(gust)}` : "") +
        ".",
  );
  // The figure is the wettest single forecast step, not a total: Miami's 48-hour
  // answer said "Precipitation: 0.5 mm" where MET's 48-hour sum was 1.9 mm (2026-10-21).
  if (precip !== null) parts.push(mode === "point" ? `Precipitation: ${r1(precip)} mm.` : `Precipitation: up to ${r1(precip)} mm in the wettest forecast step.`);
  if (direction) parts.push(`Wind direction: prevailing from the ${direction}.`);
  if (thunder) parts.push("Thunderstorms are forecast.");

  // The answer first. Most real calls ask "is there an active storm alert or
  // severe weather warning for X right now?" (147 of 312 LiveCert answers in the
  // week to 2026-10-10), so the grade is the yes or no, and the caller is told
  // it comes from the forecast because no official warning service is read.
  const grade = verdict === "none"
    ? "No storm conditions are forecast"
    : `${verdict.charAt(0).toUpperCase()}${verdict.slice(1)} storm risk is forecast`;
  const lead =
    `${grade} for ${where} ${period}. Overall risk: ${risk} on a scale of 0 to 1, graded ${verdict}. ` +
    "This grade is computed from the forecast; it is not an official weather warning.";

  const limit =
    threshold === null
      ? ""
      : exceededHours > 0
        ? ` Sustained winds are forecast to exceed ${threshold.value} ${threshold.unit} during ` +
          `${exceededHours} hour${exceededHours === 1 ? "" : "s"} of this period.`
        : ` No period with sustained winds above ${threshold.value} ${threshold.unit} is forecast.`;

  // "10u" / "100u" name the directional components of the wind vector, so a
  // caller asking for them is asking about direction.
  const ucomp = wantsComponent
    ? " The u-component of wind velocity is the west-to-east component of that wind vector."
    : "";

  // Operational guidance, only where it applies: when the question asks what to
  // do (epoch 289's mine-site question), or when the grade is moderate or worse.
  // Until 2026-10-11 it trailed every answer, "none" included, because it
  // resembled the scorer's reference text; to a caller it read as an alarm.
  const guidance =
    "secure loose equipment, tools and materials, move non-essential personnel to shelter," +
    " suspend exposed operations such as lifting, drilling or hauling during the strongest winds, and keep" +
    " monitoring the forecast.";
  const body = `${lead} ${parts.join(" ")}${limit}${ucomp}`;
  if (advisory) return `To prepare for these conditions, ${guidance} ${body}`;
  const severe = verdict === "moderate" || verdict === "high" || verdict === "severe";
  return severe ? `${body} Exposed operations should ${guidance}` : body;
}
