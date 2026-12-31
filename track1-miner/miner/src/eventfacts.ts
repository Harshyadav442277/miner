/**
 * Event contracts that name the official record settling them: a USGS earthquake (by area and dates, or by event
 * id), an ECB key rate against a level on a day, and a vulnerability's listing in CISA's KEV catalogue by a date.
 * Routed questions of these shapes were answered "no prediction market found" (feed, 2026-12-30).
 * Each returns null when the question is not of its shape or the record was not read, so nothing is settled by guess.
 */
import { kevCatalogue, type KevEntry } from "./exploit-feeds";
import { lookupPlace } from "./places";
import { geocode } from "./weather-upstream";
import { keyRates } from "./web-records";
import type { EventOutcomeResult } from "./eventoutcome";

const TIMEOUT_MS = Number(process.env.EVENT_TIMEOUT_MS ?? 5_000);
const USGS = "https://earthquake.usgs.gov/fdsnws/event/1/query";
const ECB_PAGE = "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html";
const MONTH = "(?:january|february|march|april|may|june|july|august|september|october|november|december)";
const DATE = String.raw`(?:\d{4}-\d\d-\d\d|\d{1,2}\s+${MONTH},?\s+\d{4}|${MONTH}\s+\d{1,2},?\s+\d{4})`;
const DAY_MS = 86_400_000;

/** Every date written in the text, as ISO days, in order. Pure. */
export function datesIn(text: string): string[] {
  return (String(text ?? "").match(new RegExp(DATE, "gi")) ?? []).flatMap((d) => {
    if (/^\d{4}-/.test(d)) return [d];
    const t = Date.parse(`${d.replace(",", "")} UTC`);
    return Number.isFinite(t) ? [new Date(t).toISOString().slice(0, 10)] : [];
  });
}

/** "January 2024" or "2024" after the place, as its first and last day. Pure. */
export function periodIn(text: string): string[] {
  const month = text.match(new RegExp(`\\b(${MONTH})\\s+((?:19|20)\\d\\d)\\b`, "i"));
  if (month) {
    const m = new Date(`${month[1]} 1, ${month[2]} UTC`).getUTCMonth();
    const day = (d: Date): string => d.toISOString().slice(0, 10);
    return [day(new Date(Date.UTC(Number(month[2]), m, 1))), day(new Date(Date.UTC(Number(month[2]), m + 1, 0)))];
  }
  const year = text.match(/\b(?:19|20)\d\d\b/)?.[0];
  return year ? [`${year}-01-01`, `${year}-12-31`] : [];
}

export interface Condition { field: "magnitude" | "depth"; op: ">" | ">=" | "<" | "<=" | "="; level: number }

/** "magnitude exceeded 6.1 and depth was at most 35 km", "magnitude 5.5 or above". Pure. */
export function quakeConditions(q: string): Condition[] {
  const out: Condition[] = [];
  const words: Array<[RegExp, Condition["op"]]> = [[/exceed(?:s|ed)?|above|over|greater than|more than|deeper than/, ">"], [/at least|no less than/, ">="], [/below|under|less than|shallower than/, "<"], [/at most|no more than|no deeper than/, "<="]];
  for (const m of q.matchAll(/\b(magnitude|depth)\s+(?:was\s+|is\s+|of\s+)?(exceed(?:s|ed)?|above|over|greater than|more than|deeper than|at least|no less than|below|under|less than|shallower than|at most|no more than|no deeper than)\s+(\d+(?:\.\d+)?)/gi)) {
    out.push({ field: m[1]!.toLowerCase() as Condition["field"], op: words.find(([re]) => re.test(m[2]!.toLowerCase()))![1], level: Number(m[3]) });
  }
  const bare = q.match(/\b(?:magnitude|M)\s*(\d(?:\.\d+)?)\s*(?:or\s+(?:more|greater|higher|above|stronger)|\+)/i);
  if (bare && !out.some((c) => c.field === "magnitude")) out.push({ field: "magnitude", op: ">=", level: Number(bare[1]) });
  // A rule quoted and then restated names each condition twice.
  return out.filter((c, i) => out.findIndex((d) => d.field === c.field && d.op === c.op && d.level === c.level) === i);
}

const holds = (v: number, c: Condition): boolean => (c.op === ">" ? v > c.level : c.op === ">=" ? v >= c.level : c.op === "<" ? v < c.level : c.op === "=" ? v === c.level : v <= c.level);
const said = (c: Condition): string => `${c.field} ${({ ">": "above", ">=": "at least", "<": "below", "<=": "at most", "=": "exactly" })[c.op]} ${c.level}${c.field === "depth" ? " km" : ""}`;

export interface AreaAsk { minMagnitude: number; radiusKm: number; place: string; latitude: number | null; longitude: number | null; start: string; end: string }

/** "… magnitude 6.5 or more within 100 km of Hualien (23.99, 121.6) from 1 February 2018 to 20 February 2018 …". Pure. */
export function areaAsk(q: string): AreaAsk | null {
  if (!/\b(?:quake|earthquake)\b/i.test(q)) return null;
  const min = quakeConditions(q).find((c) => c.field === "magnitude" && (c.op === ">=" || c.op === ">"));
  const near = q.match(/\bwithin\s+(\d{1,4})\s*km\s+of\s+(.+?)(?:\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\))?\s*[,"]?\s+(?:from|between|on|during|in)\s+/i);
  if (!min || !near) return null;
  const rest = q.slice(near.index! + near[0].length - 8);
  const days = datesIn(rest).length ? datesIn(rest) : periodIn(rest);
  if (!days.length) return null;
  return { minMagnitude: min.level, radiusKm: Number(near[1]), place: near[2]!.trim(), latitude: near[3] ? Number(near[3]) : null, longitude: near[4] ? Number(near[4]) : null,
    start: days[0]!, end: days[1] && days[1] >= days[0]! ? days[1] : days[0]! };
}

interface Feature { id?: string; properties?: { mag?: number; place?: string; time?: number }; geometry?: { coordinates?: number[] } }

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const settled = (yes: boolean, venue: string, source: string, reason: string): EventOutcomeResult => ({
  verdict: "resolved", confidence: 0.95, outcome: yes ? "Yes" : "No", market: null, event: null, venue, play_money: false, source, reason: `${yes ? "Yes" : "No"}: ${reason}`,
});

const quakeLine = (f: Feature): string => `magnitude ${f.properties?.mag} quake ${f.id ?? ""}, ${f.properties?.place}, ${new Date(f.properties?.time ?? 0).toISOString().slice(0, 16).replace("T", " ")} UTC, ${f.geometry?.coordinates?.[2]} km deep`;

async function quakeById(q: string): Promise<EventOutcomeResult | null> {
  const id = /\b(?:usgs|comcat|seismic|quake|earthquake)\b/i.test(q) ? q.match(/\b(?:us|ci|nc|ak|hv|uw|nn|se|mb|pr|uu|nm|ok|tx|at|ld|pt)[0-9][0-9a-z]{6,9}\b/i)?.[0] : null;
  const wanted = quakeConditions(q);
  if (!id || !wanted.length) return null;
  const f = (await getJson(`${USGS}?format=geojson&eventid=${id.toLowerCase()}`)) as Feature;
  const mag = f.properties?.mag, depth = f.geometry?.coordinates?.[2];
  if (typeof mag !== "number" || typeof depth !== "number") return null;
  const yes = wanted.every((c) => holds(c.field === "magnitude" ? mag : depth, c));
  return settled(yes, "USGS earthquake catalogue", USGS, `the rule needs ${wanted.map(said).join(" and ")}, and the USGS lists ${quakeLine(f)}.`);
}

async function quakeByArea(q: string, now: Date): Promise<EventOutcomeResult | null> {
  const ask = areaAsk(q);
  if (!ask) return null;
  const at = ask.latitude !== null && ask.longitude !== null ? { latitude: ask.latitude, longitude: ask.longitude }
    : lookupPlace(ask.place) ?? (await geocode(ask.place, 3_000).catch(() => null));
  if (!at || Math.abs(at.latitude) > 90 || Math.abs(at.longitude) > 180) return null;
  const after = Date.parse(`${ask.end}T00:00:00Z`) + DAY_MS;
  const got = (await getJson(`${USGS}?format=geojson&starttime=${ask.start}&endtime=${new Date(after).toISOString().slice(0, 10)}&minmagnitude=${ask.minMagnitude}` +
    `&latitude=${at.latitude}&longitude=${at.longitude}&maxradiuskm=${ask.radiusKm}&orderby=magnitude&limit=200`)) as { features?: Feature[] };
  const features = got.features ?? [];
  const span = ask.start === ask.end ? `on ${ask.start} (UTC)` : `from ${ask.start} to ${ask.end} (UTC)`;
  // A period still running can yet produce one, so only a hit settles it.
  if (!features.length && after > now.getTime()) return null;
  return settled(features.length > 0, "USGS earthquake catalogue", USGS, features.length
    ? `the deciding event is the ${quakeLine(features[0]!)}${features.length > 1 ? `, the largest of ${features.length} that fit` : ""}.`
    : `the USGS catalogue lists no quake of magnitude ${ask.minMagnitude} or more within ${ask.radiusKm} km of ${ask.place} ${span}.`);
}

export interface PolicyAsk { rate: "mro" | "dfr"; date: string; op: ">" | ">=" | "<" | "<=" | "="; level: number }

/** "was the interest rate on the main refinancing operations … at or above 4.10% on 25 May 2023?" Pure. */
export function policyAsk(q: string): PolicyAsk | null {
  if (!/\b(?:ecb|eurosystem|european central bank)\b/i.test(q)) return null;
  const rate = /main refinancing/i.test(q) ? "mro" : /deposit (?:facility|rate)/i.test(q) ? "dfr" : null;
  const m = q.match(/\b(at or above|at or below|at least|at most|above|below|over|under|exactly|equal to)\s+(\d+(?:\.\d+)?)\s*(?:%|per\s?cent)/i);
  const date = datesIn(q)[0];
  if (!rate || !m || !date) return null;
  const w = m[1]!.toLowerCase();
  return { rate, date, op: w === "at or above" || w === "at least" ? ">=" : w === "at or below" || w === "at most" ? "<=" : w === "above" || w === "over" ? ">" : w === "exactly" || w === "equal to" ? "=" : "<", level: Number(m[2]) };
}

async function policyRate(q: string, now: Date): Promise<EventOutcomeResult | null> {
  const ask = policyAsk(q);
  if (!ask || ask.date > now.toISOString().slice(0, 10)) return null;
  const r = await fetch(ECB_PAGE, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const row = r.ok ? keyRates(await r.text())?.find((x) => x.date <= ask.date) : null;
  const value = row?.[ask.rate];
  if (!row || typeof value !== "number") return null;
  const yes = holds(value, { field: "magnitude", op: ask.op, level: ask.level });
  return settled(yes, "European Central Bank", ECB_PAGE,
    `the ECB ${ask.rate === "mro" ? "main refinancing" : "deposit facility"} rate in force on ${ask.date} was ${value.toFixed(2)}% (from ${row.date}), ${value === ask.level ? "exactly" : value > ask.level ? "above" : "below"} ${ask.level.toFixed(2)}%.`);
}

export interface ChangeAsk { rate: "mro" | "dfr"; date: string; move: "up" | "down" | "any" | "none"; points: number | null; to: number | null }

/** "Did the ECB raise its deposit facility rate on 17 December 2026?" Null for a level asked, a negation or no single day. Pure. */
export function changeAsk(q: string): ChangeAsk | null {
  if (!/\b(?:ecb|eurosystem|european central bank)\b/i.test(q) || /\bnot\b|n't\b/i.test(q) || policyAsk(q)) return null;
  if (!/\b(?:rates?)\b/i.test(q)) return null;
  const move = /\b(?:unchanged|hold|holds|held|keep|keeps|kept|leave|leaves|left)\b/i.test(q) ? "none"
    : /\b(?:raise|raises|raised|hike|hikes|hiked|increase|increases|increased|lift|lifts|lifted)\b/i.test(q) ? "up"
    : /\b(?:cut|cuts|lower|lowers|lowered|reduce|reduces|reduced|decrease|decreases|decreased)\b/i.test(q) ? "down"
    : /\b(?:change|changes|changed|move|moves|moved)\b/i.test(q) ? "any" : null;
  const days = datesIn(q);
  // "In June 2024" names the month the decision was taken: recall said the rate did not change that month (2026-12-31).
  const month = days.length ? null : q.match(new RegExp(`\\b(?:in|during|at\\s+its)\\s+(${MONTH})\\s+(20\\d\\d)\\b`, "i"));
  if (month) days.push(`${month[2]}-${String(new Date(`${month[1]} 1, 2000 UTC`).getUTCMonth() + 1).padStart(2, "0")}`);
  if (!move || days.length !== 1) return null;
  const bp = q.match(/\bby\s+(\d+(?:\.\d+)?)\s*(basis\s+points?|bps?\b|percentage\s+points?)/i);
  const to = q.match(/\bto\s+(\d+(?:\.\d+)?)\s*(?:%|per\s?cent)/i);
  return { rate: /main refinancing/i.test(q) ? "mro" : "dfr", date: days[0]!, move, points: bp ? Number(bp[1]) / (/percentage/i.test(bp[2]!) ? 1 : 100) : null, to: to ? Number(to[1]) : null };
}

/**
 * The ECB table dates a change by when it takes effect, the Wednesday after a Thursday decision, so a day asked about is
 * matched with a change on it, or six days later when it is a Thursday. Any other change within nine days is not
 * guessed to be that day's: null. Null too while the window is still open and empty. Pure.
 */
export function changeOutcome(ask: ChangeAsk, rows: Array<{ date: string; dfr: number; mro: number | null }>, today: string): { yes: boolean; reason: string } | null {
  const month = ask.date.length === 7;
  // The last day asked about: the day itself, or the month's last.
  const end = month ? new Date(Date.UTC(Number(ask.date.slice(0, 4)), Number(ask.date.slice(5)), 0)).toISOString().slice(0, 10) : ask.date;
  if (ask.date > today || !rows.length || rows[rows.length - 1]!.date > end) return null;
  const gap = (d: string): number => Math.round((Date.parse(d) - Date.parse(end)) / DAY_MS);
  const name = ask.rate === "mro" ? "main refinancing" : "deposit facility";
  const thursday = new Date(`${end}T00:00:00Z`).getUTCDay() === 4;
  const decided = (d: string): string => new Date(Date.parse(d) - 6 * DAY_MS).toISOString().slice(0, 7);
  const i = rows.findIndex((r) => (month ? decided(r.date) === ask.date : gap(r.date) === 0 || (thursday && gap(r.date) === 6)));
  if (!month && i < 0 && rows.some((r) => gap(r.date) > 0 && gap(r.date) <= 9)) return null;
  const after = i < 0 ? undefined : rows[i]![ask.rate], before = i < 0 ? undefined : rows[i + 1]?.[ask.rate];
  if (i >= 0 && (typeof after !== "number" || typeof before !== "number")) return null;
  const delta = i < 0 ? 0 : Number((after! - before!).toFixed(2));
  if (i < 0 && gap(today) < 9) return null;
  const level = i < 0 ? rows.find((r) => r.date <= end)?.[ask.rate] : after;
  if (typeof level !== "number") return null;
  const moved = ask.move === "up" ? delta > 0 : ask.move === "down" ? delta < 0 : ask.move === "any" ? delta !== 0 : delta === 0;
  const yes = moved && (ask.points === null || Math.abs(delta) === ask.points) && (ask.to === null || level === ask.to);
  const said = delta === 0
    ? month ? `the ECB table lists no change to the ${name} rate decided in ${ask.date}; it stood at ${level.toFixed(2)}% at the month's end.`
      : `the ECB table lists no change to the ${name} rate taking effect on ${ask.date} or in the nine days after; it stood at ${level.toFixed(2)}%.`
    : `the ECB ${name} rate was ${delta > 0 ? "raised" : "lowered"} from ${before!.toFixed(2)}% to ${level.toFixed(2)}% with effect from ${rows[i]!.date}; the ECB dates a change by when it takes effect, six days after a Thursday decision.`;
  return { yes, reason: said };
}

async function policyChange(q: string, now: Date): Promise<EventOutcomeResult | null> {
  const ask = changeAsk(q);
  if (!ask) return null;
  const r = await fetch(ECB_PAGE, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const rows = r.ok ? keyRates(await r.text()) : null;
  const got = rows ? changeOutcome(ask, rows, now.toISOString().slice(0, 10)) : null;
  return got ? settled(got.yes, "European Central Bank", ECB_PAGE, got.reason) : null;
}

export interface KevAsk { cve: string; by: string | null }

/** "CVE-2021-44228 will be on CISA's KEV list by 15 December 2021." Pure. */
export function kevAsk(q: string): KevAsk | null {
  const cve = q.match(/\bCVE-\d{4}-\d{4,7}\b/i)?.[0];
  if (!cve || !/\bKEV\b|known[- ]exploited/i.test(q)) return null;
  return { cve: cve.toUpperCase(), by: datesIn(q)[0] ?? null };
}

/** Pure: null while a future deadline can still be met. */
export function kevOutcome(ask: KevAsk, entry: KevEntry | undefined, today: string): { yes: boolean; reason: string } | null {
  if (entry && (!ask.by || entry.added <= ask.by)) return { yes: true, reason: `CISA added ${ask.cve} to the Known Exploited Vulnerabilities catalogue on ${entry.added}${ask.by ? `, by the ${ask.by} asked` : ""}.` };
  if (entry) return { yes: false, reason: `CISA added ${ask.cve} to the Known Exploited Vulnerabilities catalogue on ${entry.added}, after the ${ask.by} asked.` };
  if (ask.by && ask.by >= today) return null;
  return { yes: false, reason: `CISA's Known Exploited Vulnerabilities catalogue does not list ${ask.cve}.` };
}

async function kevListing(q: string, now: Date): Promise<EventOutcomeResult | null> {
  const ask = kevAsk(q);
  if (!ask) return null;
  const kev = await kevCatalogue();
  const got = kev ? kevOutcome(ask, kev.entries.get(ask.cve), now.toISOString().slice(0, 10)) : null;
  return got ? settled(got.yes, "CISA Known Exploited Vulnerabilities", "https://www.cisa.gov/known-exploited-vulnerabilities-catalog", got.reason) : null;
}

export async function resolveFact(question: string, now: Date): Promise<EventOutcomeResult | null> {
  for (const read of [quakeById, quakeByArea, policyRate, policyChange, kevListing]) {
    const got = await read(question, now).catch(() => null);
    if (got) return got;
  }
  return null;
}
