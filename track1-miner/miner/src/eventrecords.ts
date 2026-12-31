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

export interface QuakeAsk {
  minMagnitude: number; start: string; end: string; place: string; radiusKm: number | null;
  /** One magnitude named without "or more": a quake within 0.2 of it is a Yes, and a larger one is never a No. */
  named?: number;
  /** Set for a question in plain words, whose place is only a name to look for: a miss never reads as "No". */
  loose?: boolean;
}

const isoDay = (day: string, month: string, year: string): string | null => {
  const i = MONTHS.indexOf(month.toLowerCase());
  return i < 0 ? null : `${year}-${String(i + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
};

const MONTH = `(?:${MONTHS.join("|")})`;
const ORDINAL = "(?:st|nd|rd|th)?";
const DAY = `(?:\\d{4}-\\d\\d-\\d\\d|\\d{1,2}${ORDINAL}\\s+${MONTH},?\\s+\\d{4}|${MONTH}\\s+\\d{1,2}${ORDINAL},?\\s+\\d{4})`;

/** "2024-01-01", "1 January 2024" or "January 1, 2024" as an ISO day. */
function readDay(text: string): string | null {
  if (/^\d{4}-\d\d-\d\d$/.test(text)) return text;
  const dm = text.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+),?\s+(\d{4})$/i);
  if (dm) return isoDay(dm[1]!, dm[2]!, dm[3]!);
  const md = text.match(/^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i);
  return md ? isoDay(md[2]!, md[1]!, md[3]!) : null;
}

/** The days a plain question covers: a range, one day, a month or a year, with the words that said it. */
function period(q: string): { start: string; end: string; said: string } | null {
  const range = q.match(new RegExp(`\\b(?:between|from)\\s+(${DAY})\\s+(?:and|to)\\s+(${DAY})`, "i"));
  if (range) {
    const start = readDay(range[1]!), end = readDay(range[2]!);
    return start && end && start <= end ? { start, end, said: range[0] } : null;
  }
  const one = q.match(new RegExp(`\\bon\\s+(${DAY})`, "i"));
  if (one) { const d = readDay(one[1]!); return d ? { start: d, end: d, said: one[0] } : null; }
  const month = q.match(new RegExp(`\\b(?:in|during)\\s+(${MONTH}),?\\s+(\\d{4})\\b`, "i"));
  if (month) {
    const m = MONTHS.indexOf(month[1]!.toLowerCase()) + 1;
    const last = new Date(Date.UTC(Number(month[2]), m, 0)).getUTCDate();
    const head = `${month[2]}-${String(m).padStart(2, "0")}`;
    return { start: `${head}-01`, end: `${head}-${last}`, said: month[0] };
  }
  const year = q.match(/\b(?:in|during)\s+((?:19|20)\d\d)\b/i);
  return year ? { start: `${year[1]}-01-01`, end: `${year[1]}-12-31`, said: year[0] } : null;
}

/** The first capitalised name after "in", "near", "off", "hit" or "struck". */
function placeNamed(q: string): string | null {
  const re = /\b(?:[Ii]n|[Nn]ear|[Oo]ff|[Ss]truck|[Hh]its?|[Ss]trikes?|[Ss]haken?)\s+(?:the\s+)?(\p{Lu}[\p{L}'’.-]*(?:(?:,\s*|\s+(?:of\s+)?)\p{Lu}[\p{L}'’.-]*)*)/gu;
  for (const m of q.matchAll(re)) {
    const name = m[1]!.replace(/['’]s\b/, "").replace(/[.,]+$/, "");
    if (!new RegExp(`^(?:USGS|UTC|${MONTHS.join("|")})\\b`, "i").test(name)) return name;
  }
  return null;
}

/**
 * The two shapes routed questions take ("Did the USGS list a quake of magnitude 7 or more east-north-east of Nagqu, China
 * on 22 October 2026 (UTC)?", "… within 300 km of Berlin, Germany between 2025-01-01 and 2025-06-30"), and the same
 * asked in plain words ("Did a magnitude 7.5 earthquake hit Japan on 1 January 2024?"). Pure.
 */
export function quakeAsk(q: string): QuakeAsk | null {
  if (!/\b(?:quake|earthquake)\b/i.test(q)) return null;
  // A ceiling ("magnitude 5 or less") is not read.
  if (/\b(?:or\s+(?:less|lower|smaller|weaker)|below|under|less\s+than|at\s+most)\b/i.test(q)) return null;
  const floor = q.match(/\b(?:magnitude|M)\s*(\d(?:\.\d+)?)\s*(?:or\s+(?:more|greater|higher|above|stronger|larger|bigger)\b|\+)/i)
    ?? q.match(/\b(?:at\s+least|(?:greater|more|stronger|larger|bigger)\s+than|above|over)\s+(?:a\s+)?(?:magnitude|M)\s*(\d(?:\.\d+)?)/i);
  const exact = floor ? null : q.match(/\b(?:magnitude|M)[\s-]*(\d(?:\.\d+)?)(?![\d.])/i) ?? q.match(/\b(\d\.\d)[\s-]+magnitude\b/i);
  if (!floor && !exact) return null;
  const min = floor ? Number(floor[1]) : Math.round((Number(exact![1]) - 0.2) * 10) / 10;
  const size = { minMagnitude: min, ...(exact ? { named: Number(exact[1]) } : {}) };
  const within = q.match(/\bwithin\s+(\d{1,4})\s*km\s+of\s+(.+?)\s+between\s+(\d{4}-\d\d-\d\d)\s+and\s+(\d{4}-\d\d-\d\d)\b/i);
  if (within) return { ...size, radiusKm: Number(within[1]), place: within[2]!.trim(), start: within[3]!, end: within[4]! };
  const on = q.match(/\b(?:north|south|east|west)[a-z-]*\s+of\s+(.+?)\s+on\s+(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\b/i);
  const day = on ? isoDay(on[2]!, on[3]!, on[4]!) : null;
  if (on && day) return { ...size, radiusKm: null, place: on[1]!.trim(), start: day, end: day };
  const when = period(q);
  const named = when ? placeNamed(q.replace(when.said, " ")) : null;
  // No place, only "worldwide": every quake of the size counts, and the place is left empty.
  const place = named ?? (/\b(?:worldwide|anywhere|globally|in\s+the\s+world|on\s+earth)\b/i.test(q) ? "" : null);
  return when && place !== null ? { ...size, radiusKm: null, place, start: when.start, end: when.end, loose: true } : null;
}

interface Feature { properties?: { mag?: number; place?: string; time?: number } }

/** Whether a USGS place names this, as whole words: "Oman" is not in "Romania", nor "Mexico" in "New Mexico". Pure. */
export function placeNames(place: string, name: string): boolean {
  const n = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const other = /^(?:new|south|north|gulf)\b/.test(n) ? "" : "(?<!\\b(?:new|south|north|gulf of) )";
  return new RegExp(`${other}(?<!\\p{L})${n}(?!\\p{L})`, "u").test(place.toLowerCase());
}

/** The catalogue events that fit: all within the radius asked, or those whose USGS place names it. Pure. */
export function quakeHits(ask: QuakeAsk, features: Feature[]): Feature[] {
  if (ask.radiusKm !== null || ask.place === "") return features;
  const town = ask.place.split(",")[0]!.trim();
  return features.filter((f) => placeNames(f.properties?.place ?? "", town));
}

const PAGE = 200;
const stamp = (t: number | undefined): string => new Date(t ?? 0).toISOString().slice(0, 16).replace("T", " ");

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
    const r = await fetch(`${USGS}?format=geojson&starttime=${ask.start}&endtime=${after.toISOString().slice(0, 10)}&minmagnitude=${ask.minMagnitude}${area}&orderby=magnitude&limit=${PAGE}`,
      { headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return null;
    features = ((await r.json()) as { features?: Feature[] }).features ?? [];
  } catch {
    return null;
  }
  const hits = quakeHits(ask, features);
  const top = ask.named === undefined ? Infinity : ask.named + 0.2;
  const hit = hits.find((f) => (f.properties?.mag ?? 0) <= top + 1e-9)?.properties;
  const larger = hit ? undefined : hits[0]?.properties;
  const open = after.getTime() > now.getTime();
  // A period still running can yet produce one, so only a hit settles it.
  if (!hit && !larger && open) return null;
  const span = ask.start === ask.end ? `on ${ask.start} (UTC)` : `between ${ask.start} and ${ask.end} (UTC)`;
  const size = `${ask.minMagnitude} or more`;
  const base = { market: null, event: null, venue: "USGS earthquake catalogue", play_money: false, source: USGS };
  if (larger) {
    return { ...base, verdict: "unresolved", confidence: 0.6, outcome: null,
      reason: `The USGS lists a magnitude ${larger.mag} quake, ${larger.place}, ${stamp(larger.time)} UTC, which is larger than the ${ask.named} named; it lists none within 0.2 of ${ask.named} there ${span}.` };
  }
  if (!hit && features.length) {
    // USGS names many quakes by sea, region or town alone, so a plain question's miss among other quakes settles nothing.
    if (ask.loose) {
      const some = features.slice(0, 3).map((f) => `magnitude ${f.properties?.mag}, ${f.properties?.place}, ${stamp(f.properties?.time).slice(0, 10)}`).join("; ");
      const count = features.length >= PAGE ? `at least ${PAGE}` : String(features.length);
      return { ...base, verdict: "unresolved", confidence: 0.5, outcome: null,
        reason: `Not settled: the USGS catalogue lists ${count} quakes of magnitude ${size} ${span}, and none of the places read names ${ask.place}. USGS does not always name the country, so check the largest: ${some}.` };
    }
    // A town spelt otherwise by the USGS would read as "No": with a quake of that size elsewhere in the same country, or a
    // list cut short, nothing is settled.
    const country = ask.place.split(",").pop()!.trim();
    if (ask.radiusKm === null && (features.length >= PAGE || features.some((f) => placeNames(f.properties?.place ?? "", country)))) return null;
  }
  const where = ask.radiusKm !== null ? `within ${ask.radiusKm} km of ${ask.place}` : `placed near ${ask.place}`;
  const word = hit ? "Yes" : "No";
  return { ...base, verdict: "resolved", confidence: hit || ask.radiusKm !== null ? 0.95 : 0.85, outcome: word,
    reason: hit
      ? `${word}: the USGS lists a magnitude ${hit.mag} quake, ${hit.place}, ${stamp(hit.time)} UTC.`
      : ask.loose
        ? `${word}: the USGS catalogue lists no quake of magnitude ${size} anywhere ${span}, so none${ask.place ? ` in ${ask.place}` : ""}.`
        : `${word}: the USGS catalogue lists no quake of magnitude ${size} ${where} ${span}.` };
}
