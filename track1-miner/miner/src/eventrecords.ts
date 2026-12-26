/**
 * EVENT_OUTCOME questions a public record settles outright, with no market: an ECB reference rate against a level,
 * and whether the USGS catalogue lists a quake of a size near a place. Both shapes appear in routed questions
 * (feed, 2026-12-25) and were answered "no prediction market found".
 */
import { fetchHistorical, formatRate, notACurrency } from "./currency";
import { lookupPlace } from "./places";
import type { EventOutcomeResult } from "./eventoutcome";

const TIMEOUT_MS = Number(process.env.EVENT_TIMEOUT_MS ?? 5_000);
const USGS = "https://earthquake.usgs.gov/fdsnws/event/1/query";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export interface RateAsk { base: string; quote: string; date: string; above: boolean; orEqual: boolean; level: number }

/** "… the USD/JPY ECB reference rate on 2024-07-02 is below 162.53." Null for any other shape. Pure. */
export function rateAsk(q: string): RateAsk | null {
  const m = q.match(/\b([A-Z]{3})\s*\/\s*([A-Z]{3})\b[^?]{0,60}?\bECB\b[^?]{0,60}?\b(\d{4}-\d\d-\d\d)\b[^?]{0,40}?\b(at\s+or\s+above|at\s+or\s+below|above|over|below|under|at\s+least|at\s+most)\s+(\d+(?:\.\d+)?)/);
  if (!m || notACurrency(m[1]!) || notACurrency(m[2]!)) return null;
  const word = m[4]!.toLowerCase();
  return { base: m[1]!, quote: m[2]!, date: m[3]!, above: /above|over|least/.test(word), orEqual: /at\s/.test(word), level: Number(m[5]) };
}

export async function resolveRate(q: string, now: Date): Promise<EventOutcomeResult | null> {
  const ask = rateAsk(q);
  if (!ask || ask.date >= now.toISOString().slice(0, 10)) return null;
  const r = await fetchHistorical(ask.date, ask.base, ask.quote);
  if (!r) return null;
  const same = r.rate === ask.level;
  const yes = same ? ask.orEqual : (r.rate > ask.level) === ask.above;
  const word = yes ? "Yes" : "No";
  return { verdict: "resolved", confidence: 0.9, outcome: word, market: null, event: null, venue: "European Central Bank", play_money: false,
    source: "European Central Bank reference rates, read through api.frankfurter.dev",
    reason: `${word}: the ECB reference rate for ${ask.base}/${ask.quote} on ${r.date} was ${formatRate(r.rate)}, ${same ? "exactly" : r.rate > ask.level ? "above" : "below"} ${ask.level}.` +
      `${r.date === ask.date ? "" : ` No rate was published on ${ask.date}, so the last one before it is used.`}` +
      `${ask.base === "EUR" ? "" : ` The ECB publishes rates against the euro, so this ${ask.base} rate is computed from them.`}` };
}

export interface QuakeAsk { minMagnitude: number; start: string; end: string; place: string; radiusKm: number | null }

const isoDay = (day: string, month: string, year: string): string | null => {
  const i = MONTHS.indexOf(month.toLowerCase());
  return i < 0 ? null : `${year}-${String(i + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
};

/**
 * "Did the USGS list a quake of magnitude 7 or more east-north-east of Nagqu, China on 22 October 2026 (UTC)?" or
 * "an earthquake of M6.0 or greater occurs within 300 km of Berlin, Germany between 2025-01-01 and 2025-06-30". Pure.
 */
export function quakeAsk(q: string): QuakeAsk | null {
  if (!/\b(?:quake|earthquake)\b/i.test(q)) return null;
  const size = q.match(/\b(?:magnitude|M)\s*(\d(?:\.\d+)?)\s*(?:or\s+(?:more|greater|higher|above|stronger)|\+)/i);
  if (!size) return null;
  const within = q.match(/\bwithin\s+(\d{1,4})\s*km\s+of\s+(.+?)\s+between\s+(\d{4}-\d\d-\d\d)\s+and\s+(\d{4}-\d\d-\d\d)\b/i);
  if (within) return { minMagnitude: Number(size[1]), radiusKm: Number(within[1]), place: within[2]!.trim(), start: within[3]!, end: within[4]! };
  const on = q.match(/\b(?:north|south|east|west)[a-z-]*\s+of\s+(.+?)\s+on\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/i);
  const day = on ? isoDay(on[2]!, on[3]!, on[4]!) : null;
  return on && day ? { minMagnitude: Number(size[1]), radiusKm: null, place: on[1]!.trim(), start: day, end: day } : null;
}

interface Feature { properties?: { mag?: number; place?: string; time?: number } }

/** The catalogue events that fit: all within the radius asked, or those whose USGS place names the town. Pure. */
export function quakeHits(ask: QuakeAsk, features: Feature[]): Feature[] {
  if (ask.radiusKm !== null) return features;
  const town = ask.place.split(",")[0]!.trim().toLowerCase();
  return features.filter((f) => (f.properties?.place ?? "").toLowerCase().includes(town));
}

export async function resolveQuake(q: string, now: Date): Promise<EventOutcomeResult | null> {
  const ask = quakeAsk(q);
  if (!ask) return null;
  const after = new Date(Date.parse(`${ask.end}T00:00:00Z`) + 86_400_000);
  if (!Number.isFinite(after.getTime())) return null;
  let area = "";
  if (ask.radiusKm !== null) {
    const at = lookupPlace(ask.place);
    if (!at) return null;
    area = `&latitude=${at.latitude}&longitude=${at.longitude}&maxradiuskm=${ask.radiusKm}`;
  }
  let features: Feature[];
  try {
    const r = await fetch(`${USGS}?format=geojson&starttime=${ask.start}&endtime=${after.toISOString().slice(0, 10)}&minmagnitude=${ask.minMagnitude}${area}&limit=200`,
      { headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return null;
    features = ((await r.json()) as { features?: Feature[] }).features ?? [];
  } catch {
    return null;
  }
  const hit = quakeHits(ask, features)[0]?.properties;
  const open = after.getTime() > now.getTime();
  // A period still running can yet produce one, so only a hit settles it.
  if (!hit && open) return null;
  // A town spelt otherwise by the USGS would read as "No": with a quake of that size elsewhere in the same country, nothing is settled.
  const country = ask.place.split(",").pop()!.trim().toLowerCase();
  if (!hit && ask.radiusKm === null && features.some((f) => (f.properties?.place ?? "").toLowerCase().includes(country))) return null;
  const span = ask.start === ask.end ? `on ${ask.start} (UTC)` : `between ${ask.start} and ${ask.end}`;
  const where = ask.radiusKm === null ? `placed near ${ask.place}` : `within ${ask.radiusKm} km of ${ask.place}`;
  const word = hit ? "Yes" : "No";
  return { verdict: "resolved", confidence: hit || ask.radiusKm !== null ? 0.95 : 0.85, outcome: word, market: null, event: null,
    venue: "USGS earthquake catalogue", play_money: false, source: USGS,
    reason: hit
      ? `${word}: the USGS lists a magnitude ${hit.mag} quake, ${hit.place}, ${new Date(hit.time ?? 0).toISOString().slice(0, 16).replace("T", " ")} UTC.`
      : `${word}: the USGS catalogue lists no quake of magnitude ${ask.minMagnitude} or more ${where} ${span}.` };
}
