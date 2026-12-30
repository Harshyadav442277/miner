/**
 * WEATHER_CHECK's dominant question, which we were answering with a range.
 *
 * Twenty-one of the thirty-three routed WEATHER_CHECK questions are the same
 * one:
 *
 *   "Is there an active storm alert or severe weather warning for <place> right
 *    now?"
 *
 * `/weather-forecast` serves both WEATHER_FORECAST and WEATHER_CHECK, and it
 * answered this with a 24-hour forecast: "hourly temperature in Celsius from
 * 25.2C to 33.2C, a precipitation probability of up to 63% …". Every number in
 * that is true and none of it says whether an alert is in effect, which is the
 * only thing the question asks. Measured 2026-09-12 against production.
 *
 * The pattern is safe against the sibling intent: of the 45 routed
 * WEATHER_FORECAST questions, ZERO contain "alert", "warning" or "advisory", so
 * a forecast question cannot be diverted here.
 *
 * WHAT THIS MAY AND MAY NOT CLAIM. We read MET Norway's forecast, not a national
 * meteorological agency's warning feed. So this never says "no warning has been
 * issued" — we cannot see an issuing authority. It says whether the forecast
 * carries alert-level conditions, and names the numbers behind that, which is
 * a statement we can actually support. Claiming an authority's silence from a
 * forecast API would be the confidently-wrong failure this repo keeps finding.
 */
import type { StormResult, StormVerdict } from "./storm";
import { extractCoords } from "./extract";

// api.weather.gov answers a point query in 1 to 3 seconds; 1.5 s timed out on most calls (audit re-check 2026-12-05) and the alert read nothing.
const NWS_TIMEOUT_MS = Number(process.env.NWS_TIMEOUT_MS ?? 4_000);
const NWS = "https://api.weather.gov/alerts/active";

export interface AlertCheckResult {
  verdict: StormVerdict;
  confidence: number;
  reason: string;
}

export interface OfficialAlert { event: string; severity: string | null; headline: string | null; ends: string | null; areas?: string }

const STATES: Record<string, string> = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE",
  "District of Columbia": "DC", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA",
  Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN",
  Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ",
  "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR",
  Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT",
  Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY", "Puerto Rico": "PR",
  Guam: "GU", "United States Virgin Islands": "VI", "American Samoa": "AS", "Northern Mariana Islands": "MP",
};

export interface WholeArea { name: string; code: string | null }

/**
 * A whole US state, territory or the country, as against a point in it. "Texas" resolves to one point in its middle, and
 * reading that point cleared the state while six alerts were active (production, 2026-12-26). Coordinates are a point. Pure.
 */
export function wholeArea(location: string, question = ""): WholeArea | null {
  if (extractCoords(question)) return null;
  if (location === "United States") return { name: "the United States", code: null };
  const name = location.match(/^([^,]+), United States$/)?.[1];
  return name && STATES[name] ? { name, code: STATES[name]! } : null;
}

/** The feed's alerts, or null when it cannot answer: an outage, a body without a `features` list, or entries none of which reads. */
async function readFeed(query: string): Promise<OfficialAlert[] | null> {
  try {
    const response = await fetch(`${NWS}${query}`, {
      headers: { accept: "application/geo+json", "user-agent": "livecert-miner/1.0 (+https://miner-wine.vercel.app)" },
      signal: AbortSignal.timeout(NWS_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const body = await response.json() as { features?: Array<{ properties?: Record<string, unknown> } | null> };
    if (!Array.isArray(body?.features)) return null;
    const alerts = body.features.map((f) => f?.properties ?? {}).filter((p) => typeof p.event === "string" || typeof p.headline === "string").map((p) => ({
      event: String(p.event ?? "official weather warning"),
      severity: typeof p.severity === "string" ? p.severity : null,
      headline: typeof p.headline === "string" && p.headline.trim() ? p.headline.trim() : null,
      ends: typeof p.ends === "string" ? p.ends : typeof p.expires === "string" ? p.expires : null,
      ...(typeof p.areaDesc === "string" ? { areas: p.areaDesc } : {}),
    }));
    return body.features.length && !alerts.length ? null : alerts;
  } catch { return null; }
}

/** The active National Weather Service alerts at a point, or null when the feed cannot answer (non-US point, outage). */
export async function officialAlerts(latitude: number | null, longitude: number | null): Promise<OfficialAlert[] | null> {
  if (latitude === null || longitude === null) return null;
  return readFeed(`?point=${latitude},${longitude}`);
}

const QUALIFIERS = /^(?:(?:coastal|inland|mainland|metro|metropolitan|far|central|north|south|east|west|northern|southern|eastern|western|northeast|northwest|southeast|southwest) )+/;
const plain = (s: string): string => s.toLowerCase().replace(/-/g, " ").replace(/, [a-z]{2}$/, "").replace(/ county$/, "").trim();

/** Is this county, or a part of it such as "Coastal Miami Dade County", among an alert's areas? Pure. */
export function namesCounty(areas: string, county: string): boolean {
  const want = plain(county);
  return areas.split(";").some((a) => { const got = plain(a.trim()); return got === want || got.replace(QUALIFIERS, "") === want; });
}

/**
 * A county is one point to the geocoder, often far inland, so an alert for its coast was missed: Miami-Dade read "no alert"
 * under a Rip Current Statement (replay, 2026-12-30). The state's alerts that name the county are added to the point's.
 */
async function withCountyAlerts(location: string, point: Promise<OfficialAlert[] | null>): Promise<OfficialAlert[] | null> {
  const m = location.match(/^([^,]+) County, ([^,]+), United States$/);
  const code = m && STATES[m[2]!];
  // Both reads run together: one after the other could take twice the feed timeout.
  const [atPoint, state] = await Promise.all([point, m && code ? readFeed(`?area=${code}`) : null]);
  if (!m || atPoint === null) return atPoint;
  const key = (a: OfficialAlert): string => `${a.event}|${a.headline}|${a.ends}`;
  const seen = new Set(atPoint.map(key));
  return [...atPoint, ...(state ?? []).filter((a) => a.areas && namesCounty(a.areas, m[1]!) && !seen.has(key(a)))];
}

/** The alerts for what was asked about: the whole state when a state was named, else the resolved point. */
export async function alertsFor(r: Pick<StormResult, "location" | "latitude" | "longitude">, question = ""): Promise<OfficialAlert[] | null> {
  const area = wholeArea(r.location ?? "", question);
  if (!area) return withCountyAlerts(r.location ?? "", officialAlerts(r.latitude, r.longitude));
  return readFeed(area.code ? `?area=${area.code}` : "");
}

/** An advisory or statement is below a watch or warning: "Dense Fog Advisory" is not a severe weather warning. */
const isAdvisory = (a: OfficialAlert): boolean => /advisory|statement|special weather|outlook/i.test(a.event) && !/warning|watch/i.test(a.event);

/** The risk grade an alert implies, from the NWS severity (Extreme, Severe, Moderate, Minor) and the product type. */
export function alertGrade(a: OfficialAlert): StormVerdict {
  // Hazards of the sea's edge and the air, not of a storm over the place: a Rip Current Statement graded Miami "moderate".
  if (/\b(?:rip\s+current|beach\s+hazards?|air\s+quality|low\s+water)\b/i.test(a.event)) return "low";
  if (/extreme/i.test(a.severity ?? "")) return "severe";
  if (isAdvisory(a)) return /minor/i.test(a.severity ?? "") || !a.severity ? "low" : "moderate";
  if (/warning/i.test(a.event) && !a.severity) return "severe";
  if (/severe/i.test(a.severity ?? "")) return "high";
  if (/moderate/i.test(a.severity ?? "")) return "moderate";
  return /warning/i.test(a.event) ? "high" : "moderate";
}

const ORDER: StormVerdict[] = ["none", "low", "moderate", "high", "severe"];
const FLOOR: Record<string, number> = { low: 0.2, moderate: 0.4, high: 0.65, severe: 0.85 };
const worst = (alerts: OfficialAlert[]): StormVerdict => alerts.map(alertGrade).reduce((m, g) => (ORDER.indexOf(g) > ORDER.indexOf(m) ? g : m), "none" as StormVerdict);
const until = (a: OfficialAlert): string => (a.ends ? ` until ${a.ends}` : "");

/** A state has no one grade: alerts cover parts of it. Warnings and watches mark it "moderate", lesser products "low". */
const areaGrade = (alerts: OfficialAlert[]): StormVerdict => (!alerts.length ? "none"
  : alerts.every((a) => isAdvisory(a) || alertGrade(a) === "low") ? "low" : "moderate");

const unread = (area: WholeArea): string =>
  `The U.S. National Weather Service alerts for ${area.name} could not be read, so whether any alert is in force there is not known.`;

/** What is active across a state: how many, the most serious by name, and that each covers only its own part. Pure. */
function areaSummary(area: WholeArea, alerts: OfficialAlert[]): string {
  if (!alerts.length) return `No active U.S. National Weather Service alert is listed anywhere in ${area.name}.`;
  const rank = (a: OfficialAlert): number => ORDER.indexOf(alertGrade(a)) * 2 + (isAdvisory(a) ? 0 : 1);
  const counts = new Map<string, number>();
  for (const a of [...alerts].sort((x, y) => rank(y) - rank(x))) counts.set(a.event, (counts.get(a.event) ?? 0) + 1);
  const names = [...counts].slice(0, 4).map(([event, n]) => (n > 1 ? `${event} (${n})` : event));
  const more = counts.size > 4 ? `, and ${counts.size - 4} other kinds` : "";
  return `The U.S. National Weather Service has ${alerts.length} active alert${alerts.length > 1 ? "s" : ""} covering parts of ${area.name}: ${names.join(", ")}${more}.`;
}

/**
 * A state's storm-risk answer. The forecast is one point's, so it says so; the alerts are the state's. An unread feed is
 * "unknown", never the point's calm and never a point read in its place.
 */
function withAreaAlerts(r: StormResult, area: WholeArea, alerts: OfficialAlert[] | null): StormResult & { official_alerts?: OfficialAlert[]; alert_scope?: string } {
  const forecast = String(r.reason ?? "").replace(/ forecast for [^.]*?(?= (?:right now|over the next|in \d))/, ` forecast at one point in ${area.name}`);
  if (alerts === null) return { ...r, verdict: "unknown", confidence: 0, alert_scope: "whole_area", reason: `${unread(area)} ${forecast}` };
  const grade = areaGrade(alerts);
  const verdict = ORDER.indexOf(grade) > ORDER.indexOf(r.verdict) ? grade : r.verdict;
  const risk_score = Number(Math.max(r.risk_score, FLOOR[grade] ?? 0).toFixed(2));
  const rest = forecast.replace(/Overall risk: [\d.]+ on a scale of 0 to 1, graded \w+\./, `Overall risk: ${risk_score} on a scale of 0 to 1, graded ${verdict}.`)
    .replace(/This grade is computed from the forecast; it is not an official weather warning\.?/, "The grade is for the state as a whole: each alert applies only to its own area.");
  return { ...r, verdict, risk_score, official_alerts: alerts, alert_scope: "whole_area", reason: `${areaSummary(area, alerts)} ${rest}`.trim() };
}

/**
 * The feed was read at a US point and lists nothing: say so first. Outside the United States it covers nothing, so nothing
 * is claimed. A state never reaches here: one point does not speak for it.
 */
function withNoAlert(r: StormResult): StormResult & { official_alerts?: OfficialAlert[] } {
  const reason = String(r.reason ?? "");
  const grade = /^(?:No storm conditions are|[A-Z][a-z]+ storm risk is) forecast\b/;
  if (!/\bUnited States$/.test(r.location ?? "") || !grade.test(reason)) return r;
  return { ...r, official_alerts: [], reason: `No active U.S. National Weather Service alert is listed for ${r.location}; ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` };
}

/**
 * A storm-risk answer raised to what the National Weather Service has issued for the point. The grade is computed from a
 * forecast model; an active Winter Storm Warning at the same place must not read "No storm conditions are forecast"
 * (audit 2026-12-05: Monument and Burlington, Colorado). The risk is never lowered, only floored at the alert's grade.
 */
export function withOfficialAlerts(r: StormResult, alerts: OfficialAlert[] | null, question = ""): StormResult & { official_alerts?: OfficialAlert[]; alert_scope?: string } {
  if (r.verdict === "unknown") return r;
  const area = wholeArea(r.location ?? "", question);
  if (area) return withAreaAlerts(r, area, alerts);
  if (!alerts) return r;
  if (!alerts.length) return withNoAlert(r);
  const grade = worst(alerts);
  const risk_score = Math.max(r.risk_score, FLOOR[grade] ?? 0);
  const verdict = ORDER.indexOf(grade) > ORDER.indexOf(r.verdict) ? grade : r.verdict;
  const first = alerts[0]!;
  const lead = `The U.S. National Weather Service has an active ${first.event} for ${r.location}${until(first)}${alerts.length > 1 ? `, and ${alerts.length - 1} other active alert${alerts.length > 2 ? "s" : ""}` : ""}.`;
  const rest = String(r.reason ?? "").replace(/^.*?[.!?](?=\s|$)\s*/, "").replace(/This grade is computed from the forecast; it is not an official weather warning\.?/, "The grade is computed from the forecast and raised to the level of the official alert.")
    .replace(/Overall risk: [\d.]+ on a scale of 0 to 1, graded \w+\./, `Overall risk: ${risk_score.toFixed(2)} on a scale of 0 to 1, graded ${verdict}.`);
  return { ...r, verdict, risk_score: Number(risk_score.toFixed(2)), official_alerts: alerts,
    reason: `${lead} ${rest}`.trim() };
}

/**
 * Read the issuing authority's active feed when the resolved point is in the
 * United States. A non-US response, an API outage, or an incomplete point
 * returns null so the forecast-based answer remains available.
 */
export async function officialAlertAnswer(r: StormResult, question = ""): Promise<AlertCheckResult | null> {
  const area = wholeArea(r.location ?? "", question);
  const active = await alertsFor(r, question);
  // A state whose alerts cannot be read gets that sentence, not the forecast of the point in its middle.
  if (active === null) return area ? { verdict: "unknown", confidence: 0, reason: unread(area) } : null;
  const direct = hazardSentence(question, r.location ?? "", active);
  if (area) {
    // A "No" about the hazard asked reads "none", as it does for a point.
    const verdict = direct?.startsWith("No") ? "none" : areaGrade(active);
    const lead = direct ? `${direct} ` : verdict === "none" ? "" : verdict === "low" ? "Advisories only, below a watch or warning: " : "Yes: ";
    // The first sentence is what is served as the answer, so the alerts are named in it ("Yes, for parts of Texas." named none).
    const said = areaSummary(area, active);
    const summary = direct?.startsWith("No") && !active.length ? "" : `${!direct && lead ? `${said.charAt(0).toLowerCase()}${said.slice(1)}` : said} `;
    return { verdict, confidence: 0.95, reason: `${lead}${summary}Source: the official weather.gov active-alert feed.` };
  }
  if (direct?.startsWith("No")) {
    const other = active.length ? ` Active there now: ${active.map((a) => a.event).join(", ")}.` : "";
    return { verdict: "none", confidence: 0.95, reason: `${direct}${other} Source: the official weather.gov active-alert feed.` };
  }
  if (active.length) {
    const p = active[0]!;
    const verdict = worst(active);
    const advisoryOnly = active.every(isAdvisory);
    const headline = p.headline ? ` ${p.headline}.` : "";
    const more = active.length > 1 ? ` ${active.length} active alerts were returned.` : "";
    const lead = advisoryOnly
      ? `There is an active ${p.event} (an advisory, below a watch or warning) for ${r.location}.`
      : `Yes. The U.S. National Weather Service lists an active ${p.event} for ${r.location}.`;
    return { verdict: advisoryOnly ? "moderate" : verdict === "high" ? "severe" : verdict, confidence: 0.95,
      reason: `${lead}${headline}${more} Source: the official weather.gov active-alert feed.` };
  }
  return { verdict: "none", confidence: 0.95,
    reason: `No active U.S. National Weather Service alert is listed for ${r.location} right now. Source: the official weather.gov active-alert feed.` };
}

/** Does the question ask whether an alert or warning is in effect? */
export function asksAlert(text: string): boolean {
  const s = String(text ?? "");
  // "Establish the weather forecast for Multan … note any warnings" asks for the forecast: it got "no active storm alert" and no
  // temperature (2026-12-26). A question that asks whether an alert is in force still reads as one.
  if (/\b(?:weather\s+)?forecast\s+(?:for|in|of|over)\b/i.test(s) && !/\b(?:is|are)\s+there\b|\b(?:in\s+(?:force|effect)|active|issued)\b[^.?]{0,40}\?/i.test(s)) return false;
  return /\b(?:alerts?|warnings?|advisor(?:y|ies))\b/i.test(s);
}

const n = (v: number | null, unit: string): string | null =>
  v === null || !Number.isFinite(v) ? null : `${Number(v.toFixed(1)).toLocaleString("en-US")} ${unit}`;

/**
 * Alert-level is read off the same graded risk STORM_ALERT reports, so the two
 * intents cannot disagree with each other about the same place and hour.
 */
export function alertAnswer(r: StormResult): AlertCheckResult {
  const where = r.location || "the requested location";
  if (r.verdict === "unknown") {
    return {
      verdict: "unknown",
      confidence: 0,
      reason:
        `Whether alert-level weather is affecting ${where} could not be determined, because the ` +
        `forecast could not be read. That is a source failure rather than an all-clear, and the two ` +
        `are not the same thing.`,
    };
  }

  const active = r.verdict === "high" || r.verdict === "severe";
  const approaching = r.verdict === "moderate";
  const facts = [
    n(r.max_wind_speed_kmh, "km/h sustained wind"),
    n(r.max_wind_gust_kmh, "km/h gusts"),
    n(r.max_precipitation_mm, "mm precipitation"),
  ].filter((x): x is string => x !== null);
  const detail = facts.length ? ` The forecast carries ${facts.join(", ")}.` : "";
  const storm = r.thunderstorm ? " Thunderstorms are in the forecast." : "";
  // The risk grade is the same one STORM_ALERT publishes, named so a reader can
  // line the two answers up.
  const graded =
    ` Overall storm risk is ${r.risk_score.toFixed(2)} on a scale of 0 to 1, graded ${r.verdict}.`;
  // Said once, plainly: this is a forecast reading, not an agency's bulletin.
  const source =
    ` This is read from the MET Norway forecast rather than from a national weather agency's ` +
    `warning feed, so it describes the conditions, not whether an authority has issued a bulletin.`;

  if (active) {
    return {
      verdict: r.verdict,
      confidence: 0.9,
      reason:
        `Yes. Alert-level weather is affecting ${where} right now.${detail}${storm}${graded}${source}`,
    };
  }
  if (approaching) {
    return {
      verdict: r.verdict,
      confidence: 0.85,
      reason:
        `Conditions at ${where} are elevated but below alert level right now.${detail}${storm}` +
        `${graded}${source}`,
    };
  }
  return {
    verdict: r.verdict,
    confidence: 0.9,
    reason:
      `No alert-level conditions are in the forecast for ${where} right now, and no warning service was read for it, so ` +
      `whether a warning is in force there is not known.${detail}${storm}${graded}${source}`,
  };
}

/**
 * "Is there a hurricane warning for Miami?": the yes or no for the hazard named, from the official feed. The answer led with an
 * unrelated Rip Current Statement (production, 2026-12-25). Null when no hazard is named, when the feed was not read, or when a
 * whole state was asked about, since the feed is read at one point. Pure.
 */
export function hazardSentence(question: string, location: string, alerts: OfficialAlert[] | null): string | null {
  const m = String(question ?? "").match(/\b(hurricane|tornado|flash\s+flood|flood|tropical\s+storm|blizzard|winter\s+storm|(?:severe\s+)?thunderstorm|storm\s+surge)\s+(warning|watch|alert)s?\b/i);
  const area = wholeArea(location, question);
  if (!m || !alerts || (!area && !/^[^,]+,[^,]+,.*\bUnited States$/.test(location))) return null;
  const hazard = m[1]!.toLowerCase().replace(/\s+/g, " "), kind = m[2]!.toLowerCase();
  const hit = alerts.find((a) => a.event.toLowerCase().includes(hazard) && (kind === "alert" || a.event.toLowerCase().includes(kind)));
  if (hit) return `Yes: a ${hit.event} is active for ${area ? `parts of ${area.name}` : location}.`;
  return `No: the U.S. National Weather Service lists no active ${hazard} ${kind} ${area ? `anywhere in ${area.name}` : `for ${location}`}.`;
}
