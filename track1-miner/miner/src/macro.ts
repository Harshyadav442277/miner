/**
 * MACRO_ECONOMIC_INDICATOR: a published statistic's latest print, from the
 * agency that publishes it, keyless (all checked 2026-10-14):
 *
 *   US CPI, core CPI, unemployment   BLS public API v1                  monthly
 *   US federal funds target range    New York Fed markets API (EFFR)    daily
 *   Euro area and EU HICP            Eurostat prc_hicp_minr (ECOICOP 2)  monthly; prc_hicp_manr stopped at 2025-12
 *   Euro area and EU unemployment    Eurostat une_rt_m                   monthly; the euro area is EA21 (Bulgaria, 2026)
 *   ECB deposit and refinancing      ECB Data Portal (FM)                daily
 *   Everything else, by country      World Bank WDI                      annual, and said to be
 *
 * A policy rate outside the US and the euro area is not read, and the answer
 * says so rather than reaching for a different statistic.
 */
import { ISO3, iso3 } from "./iso3";

const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
// Two attempts of 4.5 s each fit inside the route's 11 s watchdog.
const TIMEOUT_MS = Number(process.env.MACRO_TIMEOUT_MS ?? 4_500);
const TTL_MS = 3 * 3_600_000;

export type Indicator = "cpi" | "core_cpi" | "unemployment" | "policy_rate" | "gdp_growth" | "gdp" | "population";

export interface Reading {
  indicator: Indicator;
  region: string;
  value: number | null;
  /** A second figure where the statistic has one: the top of a target range. */
  value_high?: number | null;
  unit: string;
  period: string | null;
  frequency: "daily" | "monthly" | "annual";
  series: string;
  source: string;
  source_url: string;
  /** For the federal funds rate: the effective rate on `period`. */
  effective?: number | null;
  /** A period that is not one calendar month, in words: ONS unemployment is a rolling three-month average. */
  period_label?: string;
}

const EURO_AREA = new Set(["AT", "BE", "BG", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES"]);
const EU_OTHER = new Set(["CZ", "DK", "HU", "PL", "RO", "SE"]);
/** Outside the EU, with a monthly unemployment rate in Eurostat's une_rt_m all the same (read 2026-12-29). */
const ALSO_MONTHLY = new Set(["CH", "IS", "NO", "TR"]);

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
// Withdrawn and private-use codes share live countries' names: DD (East
// Germany) is also "Germany" in ICU, and sorted before DE it took the lookup.
const NOT_A_COUNTRY = new Set(["DD", "FX", "YU", "CS", "SU", "ZR", "TP", "BU", "AN", "NT", "EU", "EZ", "UN", "AA", "ZZ"]);
const NAMES: Array<[string, string]> = [];
for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
  const code = String.fromCharCode(a, b);
  // Every other withdrawn code: VD was "Vietnam" and sorted before VN, so Vietnam had no figures (2026-12-26). The runtime
  // writes a withdrawn code as the one that replaced it.
  if (new Intl.Locale(`und-${code}`).region !== code) continue;
  if (NOT_A_COUNTRY.has(code) || code[0] === "X" || (code[0] === "Q" && code[1]! >= "M")) continue;
  const name = regionNames.of(code);
  if (name && name !== code && !/^Unknown/.test(name)) NAMES.push([name.toLowerCase(), code]);
}
NAMES.sort((x, y) => y[0].length - x[0].length);

/** "EA" for the euro area, else an ISO 3166 alpha-2 code; US when the question names a US statistic. */
export function macroRegion(text: string): string | null {
  const s = ` ${String(text ?? "").slice(0, 600).toLowerCase()} `;
  if (/\b(?:euro\s?area|euro\s?zone|ecb|european\s+central\s+bank|hicp)\b/.test(s)) return "EA";
  if (/\b(?:u\.s\.|usa|us|united states|america|american|fed|federal reserve|fomc|federal funds|fed funds)\b/.test(s)) return "US";
  if (/\b(?:uk|u\.k\.|britain|british)\b/.test(s)) return "GB";
  for (const [name, code] of NAMES) if (s.includes(` ${name} `) || s.includes(` ${name}'s `) || s.includes(` ${name}?`) || s.includes(` ${name},`)) return code;
  return null;
}

/** The structured `country` parameter: an ISO-2 or ISO-3 code in either case, or a name. Null when it is none. Pure. */
export function countryCode(param: string): string | null {
  const p = String(param ?? "").trim();
  const u = p.toUpperCase();
  if (u === "EA" || u === "UK") return u === "UK" ? "GB" : u;
  if (u === "US") return u;
  if (/^[A-Z]{2}$/.test(u) && NAMES.some(([, code]) => code === u)) return u;
  return ISO3.get(u) ?? (p ? macroRegion(p) : null);
}

export function indicatorsAsked(text: string): Indicator[] {
  const s = String(text ?? "").slice(0, 600);
  const out: Indicator[] = [];
  if (/\bcore\s+(?:cpi|inflation|consumer\s+prices?)\b/i.test(s)) out.push("core_cpi");
  if (/\b(?:cpi|inflation|consumer\s+prices?|hicp|price\s+index)\b/i.test(s.replace(/\bcore\s+(?:cpi|inflation)\b/gi, ""))) out.push("cpi");
  if (/\b(?:unemployment|jobless)\b/i.test(s)) out.push("unemployment");
  if (/\b(?:policy|interest|deposit(?:\s+facility)?|refinanc\w*|bank|repo|key|base|cash)\s+rates?\b|\b(?:fed(?:eral)?\s+funds|target\s+range|fomc)\b/i.test(s)) out.push("policy_rate");
  if (/\bgdp\b[^.?]*\b(?:growth|grew|grow|growing|expand\w*|contract\w*)\b|\b(?:growth|grew|grow)\b[^.?]*\bgdp\b|\beconomic\s+growth\b|\beconomy\s+(?:grow|grew|grown|expand(?:ed)?|shrink|shrank|shrunk|contract(?:ed)?)\b/i.test(s)) out.push("gdp_growth");
  else if (/\bgdp\b|\bgross\s+domestic\s+product\b/i.test(s)) out.push("gdp");
  // "What share of the population is unemployed?" asks for the rate, so this is read only when nothing else is.
  if (!out.length && /\bpopulation\b|\bhow many people live\b/i.test(s)) out.push("population");
  return out;
}

const cache = new Map<string, { at: number; value: unknown }>();
async function fetchJson(url: string, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  const r = await fetch(url, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json();
}

/**
 * One retry on a failed read. Three of five archived World Bank calls (Honduras GDP growth 2026-11-24 02:06,
 * South Africa CPI 11:06, Armenia CPI 11-25 15:00 UTC) answered upstream_unavailable and each answered on re-ask;
 * the two that preceded a MACRO score (epochs 47 and 49) scored 0. A 4xx other than 429 is an answer, not an outage.
 */
const HEDGE_MS = Number(process.env.MACRO_HEDGE_MS ?? 1_500);
/**
 * The first answer of two. The World Bank left three of four simultaneous requests unanswered for two full timeouts, 9.3 s in
 * all, and answered the same URLs in 25 ms afterwards (production, 2026-12-26): a read not back in 1.5 s is asked again beside it.
 */
async function hedged(url: string, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  const final = (e: unknown): boolean => { const st = (e as { status?: number }).status; return st !== undefined && st < 500 && st !== 429; };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = fetchJson(url, timeoutMs);
  const second = new Promise<void>((go, stop) => {
    timer = setTimeout(go, HEDGE_MS);
    first.then(() => stop(new Error("answered")), (e) => (final(e) ? stop(e) : go()));
  }).then(() => fetchJson(url, timeoutMs));
  try { return await Promise.any([first, second]); }
  catch (e) { throw (e as AggregateError).errors?.find(final) ?? (e as AggregateError).errors?.[0] ?? e; }
  finally { clearTimeout(timer); }
}

const getJson = (url: string): Promise<unknown> => cached(url, () => hedged(url));
async function cached<T>(key: string, read: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const value = await read();
  cache.set(key, { at: Date.now(), value });
  return value;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (ym: string): string => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/**
 * BLS rows: the latest month with a value, and for an index its change on the same month a year earlier. A month
 * BLS never published is "-": October 2025 (the 2025 shutdown) made October 2026's change NaN, and production
 * answered "US CPI was NaN% year on year" (2026-11-25). Such a month is skipped for the latest one that can be
 * computed, and its own period is reported. Pure.
 */
export function blsReading(body: unknown, yoy: boolean, ym?: string): { value: number; period: string } | null {
  const rows = ((body as { Results?: { series?: Array<{ data?: Array<{ year: string; period: string; value: string }> }> } })
    .Results?.series?.[0]?.data ?? []).filter((r) => /^M(0[1-9]|1[0-2])$/.test(r.period));
  // A month asked for is that month's reading or nothing: never the latest in its place.
  if (ym && !rows.some((r) => `${r.year}-${r.period.slice(1)}` === ym)) return null;
  const num = (v: string): number | null => (/^\s*-?\d+(?:\.\d+)?\s*$/.test(String(v)) ? Number(v) : null);
  for (const latest of rows) {
    const now = num(latest.value);
    if (now === null) continue;
    const period = `${latest.year}-${latest.period.slice(1)}`;
    if (ym && period !== ym) continue;
    if (!yoy) return { value: now, period };
    const prior = rows.find((r) => Number(r.year) === Number(latest.year) - 1 && r.period === latest.period);
    const then = prior ? num(prior.value) : null;
    if (then === null || then === 0) continue;
    return { value: Number(((now / then - 1) * 100).toFixed(1)), period };
  }
  return null;
}

async function bls(series: string, indicator: Indicator, yoy: boolean, ym?: string): Promise<Reading | null> {
  const y = ym ? Number(ym.slice(0, 4)) : 0;
  const body = await getJson(`https://api.bls.gov/publicAPI/v1/timeseries/data/${series}${ym ? `?startyear=${y - 1}&endyear=${y}` : ""}`);
  const r = blsReading(body, yoy, ym);
  return r && { indicator, region: "US", value: r.value, unit: "%", period: r.period, frequency: "monthly", series,
    source: "US Bureau of Labor Statistics", source_url: `https://data.bls.gov/timeseries/${series}` };
}

/** The latest non-empty value of a Eurostat JSON-stat response. Pure. */
export function eurostatReading(body: unknown): { value: number; period: string } | null {
  const j = body as { value?: Record<string, number>; dimension?: { time?: { category?: { index?: Record<string, number> } } } };
  const times = Object.entries(j.dimension?.time?.category?.index ?? {}).sort((a, b) => b[1] - a[1]);
  for (const [period, i] of times) if (j.value?.[String(i)] !== undefined) return { value: j.value[String(i)]!, period };
  return null;
}

async function eurostat(dataset: string, query: string, indicator: Indicator, region: string, ym?: string): Promise<Reading | null> {
  const body = await getJson(`https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${dataset}?${query}&${ym ? `time=${ym}` : "lastTimePeriod=6"}`);
  const r = eurostatReading(body);
  return r && { indicator, region, value: r.value, unit: "%", period: r.period, frequency: "monthly", series: `${dataset}?${query}`,
    source: "Eurostat", source_url: `https://ec.europa.eu/eurostat/databrowser/view/${dataset}/default/table` };
}

/**
 * The Office for National Statistics' CPI annual rate (series D7G7, dataset MM23): the latest month with a value, or the
 * month asked ("2026-10"). The series lists `months` oldest first, each with a "2026 OCT" date and a string value. Pure.
 */
export function onsReading(body: unknown, ym?: string): { value: number; period: string } | null {
  const rows = ((body as { months?: Array<{ date?: string; value?: string }> }).months ?? []).flatMap((m) => {
    const d = String(m.date ?? "").match(/^(\d{4})\s+([A-Z]{3})$/i);
    const mi = d ? MONTH_WORDS.indexOf(d[2]!.toLowerCase()) : -1;
    const v = String(m.value ?? "").trim();
    return d && mi >= 0 && /^-?\d+(?:\.\d+)?$/.test(v) ? [{ period: `${d[1]}-${String(mi + 1).padStart(2, "0")}`, value: Number(v) }] : [];
  });
  const row = ym ? rows.find((r) => r.period === ym) : rows[rows.length - 1];
  return row ?? null;
}

/**
 * The ONS unemployment rate for ages 16 and over, seasonally adjusted (series MGSX, dataset LMS). Each "month" is a rolling
 * three-month window dated by its middle month ("2026 AUG" is July to September 2026). Returns the latest window with a
 * value, or the window ending in `ym`; `period` is the window's end month and `label` says the window in words. Pure.
 */
export function onsRollingReading(body: unknown, ym?: string): { value: number; period: string; label: string } | null {
  const rows = ((body as { months?: Array<{ date?: string; value?: string }> }).months ?? []).flatMap((m) => {
    const d = String(m.date ?? "").match(/^(\d{4})\s+([A-Z]{3})$/i);
    const mi = d ? MONTH_WORDS.indexOf(d[2]!.toLowerCase()) : -1;
    const v = String(m.value ?? "").trim();
    if (!d || mi < 0 || !/^-?\d+(?:\.\d+)?$/.test(v)) return [];
    const at = (offset: number): { y: number; m: number } => { const n = Number(d[1]) * 12 + mi + offset; return { y: Math.floor(n / 12), m: n % 12 }; };
    const [a, z] = [at(-1), at(1)];
    const label = a.y === z.y ? `${MONTHS[a.m]} to ${MONTHS[z.m]} ${z.y}` : `${MONTHS[a.m]} ${a.y} to ${MONTHS[z.m]} ${z.y}`;
    return [{ value: Number(v), period: `${z.y}-${String(z.m + 1).padStart(2, "0")}`, label }];
  });
  return (ym ? rows.find((r) => r.period === ym) : rows[rows.length - 1]) ?? null;
}

async function onsUnemployment(ym?: string): Promise<Reading | null> {
  const body = await getJson("https://www.ons.gov.uk/employmentandlabourmarket/peoplenotinwork/unemployment/timeseries/mgsx/lms/data");
  const r = onsRollingReading(body, ym);
  return r && { indicator: "unemployment", region: "GB", value: r.value, unit: "%", period: r.period, period_label: `${r.label}, a three-month average`,
    frequency: "monthly", series: "MGSX (LMS)", source: "UK Office for National Statistics",
    source_url: "https://www.ons.gov.uk/employmentandlabourmarket/peoplenotinwork/unemployment/timeseries/mgsx/lms" };
}

async function ons(ym?: string): Promise<Reading | null> {
  const body = await getJson("https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7g7/mm23/data");
  const r = onsReading(body, ym);
  return r && { indicator: "cpi", region: "GB", value: r.value, unit: "%", period: r.period, frequency: "monthly", series: "D7G7 (MM23)",
    source: "UK Office for National Statistics", source_url: "https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7g7/mm23" };
}

async function ecbRate(key: string): Promise<{ value: number; period: string } | null> {
  const j = (await getJson(`https://data-api.ecb.europa.eu/service/data/FM/${key}?lastNObservations=1&format=jsondata`)) as {
    dataSets?: Array<{ series?: Record<string, { observations?: Record<string, number[]> }> }>;
    structure?: { dimensions?: { observation?: Array<{ values?: Array<{ id: string }> }> } };
  };
  const obs = Object.entries(Object.values(j.dataSets?.[0]?.series ?? {})[0]?.observations ?? {})[0];
  const period = obs ? j.structure?.dimensions?.observation?.[0]?.values?.[Number(obs[0])]?.id : undefined;
  return obs && period && typeof obs[1][0] === "number" ? { value: obs[1][0], period } : null;
}

const WDI: Partial<Record<Indicator, [string, string]>> = {
  cpi: ["FP.CPI.TOTL.ZG", "%"], unemployment: ["SL.UEM.TOTL.ZS", "%"], gdp_growth: ["NY.GDP.MKTP.KD.ZG", "%"], gdp: ["NY.GDP.MKTP.CD", "USD"],
  population: ["SP.POP.TOTL", "people"],
};

/** The World Bank's API takes 10 to 20 s over a figure its cache does not hold (2026-12-29); the route has 11 s. */
const WDI_MS = Number(process.env.MACRO_WDI_MS ?? 7_000);
const BACKUP_MS = Number(process.env.MACRO_BACKUP_MS ?? 1_200);

interface WdiRow { date: string; value: number }

/** The latest value, or one year's, among Data360's rows. Pure. */
export function data360Row(body: unknown, year: number | null): WdiRow | null {
  const rows = ((body as { value?: Array<{ TIME_PERIOD?: string; OBS_VALUE?: string | number | null }> } | null)?.value ?? [])
    .filter((r) => /^\d{4}$/.test(r.TIME_PERIOD ?? "") && r.OBS_VALUE !== null && r.OBS_VALUE !== undefined && r.OBS_VALUE !== "" && Number.isFinite(Number(r.OBS_VALUE)) && (year === null || r.TIME_PERIOD === String(year)))
    .sort((a, b) => Number(b.TIME_PERIOD) - Number(a.TIME_PERIOD));
  return rows[0] ? { date: rows[0].TIME_PERIOD!, value: Number(rows[0].OBS_VALUE) } : null;
}

/**
 * One WDI value, latest or for a year; null when the World Bank answers that it has none, an error when it does not answer. The same
 * database is served by its newer Data360 API, asked when the first has not answered in BACKUP_MS or has failed: 56 values of four
 * series read from both on 2026-12-29 were equal. An empty Data360 reply settles nothing, so the first API's answer is then awaited.
 */
async function wdiRow(series: string, region: string, year: number | null): Promise<WdiRow | null> {
  const code = region === "EA" ? "EMU" : region;
  const first = hedged(`https://api.worldbank.org/v2/country/${code}/indicator/${series}?format=json&${year === null ? "mrnev=1" : `date=${year}`}`, WDI_MS).then((j) => {
    const row = ((j as [unknown, Array<{ date: string; value: number | null }> | null])[1] ?? []).find((r) => year === null || r.date === String(year));
    return row && row.value !== null ? { date: row.date, value: row.value } : null;
  });
  const area = iso3(region);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const backup = new Promise<void>((go, stop) => {
    timer = setTimeout(go, BACKUP_MS);
    first.then(() => stop(new Error("answered")), () => go());
  }).then(async () => {
    if (!area) throw new Error("no code");
    const period = year === null ? "" : `&timePeriodFrom=${year}&timePeriodTo=${year}`;
    const row = data360Row(await fetchJson(`https://data360api.worldbank.org/data360/data?DATABASE_ID=WB_WDI&INDICATOR=WB_WDI_${series.replace(/\./g, "_")}&REF_AREA=${area}${period}`, WDI_MS), year);
    if (!row) throw new Error("no value");
    return row;
  });
  try { return await Promise.any([first, backup]); }
  finally { clearTimeout(timer); }
}

/**
 * The latest annual WDI value, or one calendar year's, unrounded beyond four places: asked "inflation of the United States in 2023",
 * the leaders served WDI's 4.1163 while we served September 2026's monthly print (comparison, 2026-11-08), and one place served
 * 3.2 for South Africa's 2025 CPI that WDI publishes as 3.2055. Null when WDI has no such series or no value.
 */
async function worldBank(indicator: Indicator, region: string, year: number | null = null): Promise<Reading | null> {
  const w = WDI[indicator];
  if (!w) return null;
  const row = await cached(`${w[0]} ${region} ${year ?? "latest"}`, () => wdiRow(w[0], region, year));
  return row && { indicator, region, value: Number(row.value.toFixed(w[1] === "%" ? 4 : 0)), unit: w[1], period: row.date,
    frequency: "annual", series: w[0], source: "World Bank World Development Indicators", source_url: `https://data.worldbank.org/indicator/${w[0]}?locations=${region === "EA" ? "EMU" : region}` };
}

/** The year a question asks about: the `year` parameter, else "in 2023", "for 2022", "during 2021". Pure. */
export function yearAsked(question: string, yearParam = "", now = new Date()): number | null {
  const m = String(yearParam).trim().match(/^((?:19|20)\d{2})$/) ?? String(question ?? "").match(/\b(?:in|for|during|of|year)\s+((?:19|20)\d{2})\b/i)
    // "confirm its 2016 unemployment rate" was answered with 2025's (live, 2026-12-26).
    ?? String(question ?? "").match(/\b((?:19|20)\d{2})\s+(?:annual\s+)?(?:unemployment|jobless|inflation|gdp|cpi|hicp|consumer[- ]price)\b/i);
  const y = m ? Number(m[1]) : NaN;
  return Number.isInteger(y) && y >= 1960 && y <= now.getUTCFullYear() ? y : null;
}

const MONTH_WORDS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A period the question names that the latest print would silently replace: a month ("October 2026", "2025-09"), a
 * quarter ("Q2 2025") or a year after this one. "Unemployment in October 2026" was answered with November's, and "March
 * 2031" with November 2026's (G423, 2026-12-05). Pure.
 */
export function periodAsked(question: string, now = new Date()): { kind: "month"; ym: string } | { kind: "quarter"; label: string } | { kind: "future"; label: string } | null {
  const s = String(question ?? "");
  const mon = s.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(?:of\s+)?((?:19|20)\d{2})\b/i);
  const iso = s.match(/\b((?:19|20)\d{2})-(0[1-9]|1[0-2])\b(?!-)/);
  const ym = mon ? `${mon[2]}-${String(MONTH_WORDS.indexOf(mon[1]!.toLowerCase().slice(0, 3)) + 1).padStart(2, "0")}` : iso ? `${iso[1]}-${iso[2]}` : null;
  const cur = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  if (ym) return ym > cur ? { kind: "future", label: ym } : { kind: "month", ym };
  const q = s.match(/\bQ([1-4])\s*(?:of\s+)?((?:19|20)\d{2})\b|\b((?:19|20)\d{2})\s*Q([1-4])\b|\b(first|second|third|fourth)\s+quarter\s+(?:of\s+)?((?:19|20)\d{2})\b/i);
  if (q) return { kind: "quarter", label: q[0]! };
  const fy = s.match(/\b(?:in|for|during|of|year)\s+((?:19|20)\d{2})\b/i)?.[1];
  return fy && Number(fy) > now.getUTCFullYear() ? { kind: "future", label: fy } : null;
}

/** The reading for one indicator in one region, from its publisher; null when not covered. */
export async function readIndicator(indicator: Indicator, region: string, ym?: string): Promise<Reading | null> {
  const eu = region === "EA" || EURO_AREA.has(region) || EU_OTHER.has(region);
  const geo = region === "GR" ? "EL" : region;
  if (region === "US") {
    if (indicator === "cpi") return bls("CUUR0000SA0", "cpi", true, ym);
    if (indicator === "core_cpi") return bls("CUUR0000SA0L1E", "core_cpi", true, ym);
    if (indicator === "unemployment") return bls("LNS14000000", "unemployment", false, ym);
    if (ym) return null;
    if (indicator === "policy_rate") {
      const j = (await getJson("https://markets.newyorkfed.org/api/rates/unsecured/effr/last/1.json")) as {
        refRates?: Array<{ effectiveDate: string; percentRate: number; targetRateFrom: number; targetRateTo: number }>;
      };
      const r = j.refRates?.[0];
      return r ? { indicator, region, value: r.targetRateFrom, value_high: r.targetRateTo, effective: r.percentRate, unit: "%", period: r.effectiveDate,
        frequency: "daily", series: "EFFR", source: "Federal Reserve Bank of New York", source_url: "https://www.newyorkfed.org/markets/reference-rates/effr" } : null;
    }
  }
  if (eu && indicator === "cpi") return eurostat("prc_hicp_minr", `geo=${geo}&unit=RCH_A&coicop18=TOTAL`, "cpi", region, ym);
  if ((eu || ALSO_MONTHLY.has(region)) && indicator === "unemployment") {
    const r = await eurostat("une_rt_m", `geo=${region === "EA" ? "EA21" : geo}&s_adj=SA&age=TOTAL&sex=T&unit=PC_ACT`, "unemployment", region, ym);
    // Answered with no figure in the last months: the annual one below, which says it is annual.
    if (r || ym) return r;
  }
  // UK inflation is the ONS monthly rate; the World Bank annual figure below answers only when the ONS does not.
  if (region === "GB" && indicator === "cpi") {
    const r = await ons(ym).catch(() => null);
    if (r || ym) return r;
  }
  // UK unemployment is the ONS Labour Force Survey rate (MGSX); the World Bank annual figure answers only when the ONS does not.
  if (region === "GB" && indicator === "unemployment") {
    const r = await onsUnemployment(ym).catch(() => null);
    if (r || ym) return r;
  }
  // No monthly series for a policy rate or for the World Bank's annual statistics: a month asked is not answered by one.
  if (ym) return null;
  if ((region === "EA" || EURO_AREA.has(region)) && indicator === "policy_rate") {
    const [dfr, mro] = await Promise.all([ecbRate("D.U2.EUR.4F.KR.DFR.LEV"), ecbRate("D.U2.EUR.4F.KR.MRR_FR.LEV")]);
    return dfr ? { indicator, region: "EA", value: dfr.value, value_high: mro?.value ?? null, unit: "%", period: dfr.period, frequency: "daily",
      series: "FM.D.U2.EUR.4F.KR.DFR.LEV", source: "European Central Bank", source_url: "https://data.ecb.europa.eu/main-figures/ecb-interest-rates-and-exchange-rates/key-ecb-interest-rates" } : null;
  }
  if (indicator === "policy_rate" || indicator === "core_cpi") return null;
  return worldBank(indicator, region);
}

const LABEL: Record<Indicator, string> = {
  cpi: "consumer price inflation", core_cpi: "core consumer price inflation", unemployment: "unemployment rate",
  policy_rate: "policy rate", gdp_growth: "real GDP growth", gdp: "GDP", population: "population",
};

/** An annual World Bank rate as published, to three places ("5.014"); a monthly print has one. Kenya's 5.014 was said as 5.0. */
const figure = (r: Reading): string => (r.frequency === "annual" && /^World Bank/.test(r.source) ? String(Number(r.value!.toFixed(3))) : r.value!.toFixed(1));

/** Dollars and people in the unit that leaves a figure: Guyana's GDP read "$0.00 trillion". Pure. */
export const dollars = (v: number): string => v >= 1e12 ? `$${(v / 1e12).toFixed(2)} trillion` : v >= 1e9 ? `$${(v / 1e9).toFixed(2)} billion` : `$${(v / 1e6).toFixed(1)} million`;
export const people = (v: number): string => v >= 1e6 ? `${(v / 1e6).toFixed(1)} million` : v.toLocaleString("en-US");

export function describe(r: Reading): string {
  const where = r.region === "EA" ? "the euro area" : r.region === "US" ? "the US" : regionNames.of(r.region) ?? r.region;
  const when = r.period_label ?? (r.frequency === "monthly" && r.period ? monthName(r.period) : r.period);
  if (r.indicator === "policy_rate" && r.region === "US") {
    return `The federal funds target range is ${r.value!.toFixed(2)}% to ${r.value_high!.toFixed(2)}%; the effective rate was ${r.effective!.toFixed(2)}% on ${r.period} (${r.source}).`;
  }
  if (r.indicator === "policy_rate") {
    return `The ECB deposit facility rate is ${r.value!.toFixed(2)}%${r.value_high != null ? ` and its main refinancing rate ${r.value_high.toFixed(2)}%` : ""}, as of ${r.period} (${r.source}).`;
  }
  if (r.indicator === "population") return `The population of ${where} was ${people(r.value!)} in ${when} (${r.source}, annual).`;
  if (r.indicator === "gdp") return `${where[0]!.toUpperCase()}${where.slice(1)}'s GDP was ${dollars(r.value!)} in ${when} (current US dollars; ${r.source}, annual).`;
  const v = figure(r);
  const rate = r.indicator === "unemployment" || r.frequency === "annual" ? `${v}%` : `${v}% year on year`;
  return `${LABEL[r.indicator][0]!.toUpperCase()}${LABEL[r.indicator].slice(1)} in ${where} was ${rate} in ${when} (${r.source}${r.frequency === "annual" ? ", annual figure" : ""}).`;
}

/** Every statistic asked for in one sentence: the served `answer` is the first, and "GDP growth or unemployment" got one of the two. */
function oneSentence(readings: Reading[]): string {
  return readings.map((r, i) => {
    const s = describe(r);
    if (!i) return s;
    const label = LABEL[r.indicator];
    return s.startsWith(label[0]!.toUpperCase() + label.slice(1)) ? label[0] + s.slice(1) : s.replace(/^The /, "the ");
  }).reduce((a, s) => `${a.replace(/\.$/, "")}; ${s}`);
}

export interface MacroResult {
  region: string | null;
  verdict: "reported" | "not_covered" | "unknown";
  confidence: number;
  reason: string;
  error?: string;
  indicators: Reading[];
  not_covered: string[];
  /** Every region asked about, when there is more than one; `region` is the first with a figure. */
  regions?: string[];
  /** What else was asked of this region and is not in `indicators`, in words. */
  gap?: string;
  /** The calendar year asked for, when one was; the readings are then that year's annual values. */
  year: number | null;
}

/** The regions a comparison names: "Germany or France", "the US and the UK". Pure. */
export function comparedRegions(question: string): string[] {
  const s = String(question ?? "");
  if (!/\b(?:or|and|vs\.?|versus|than|compar\w+|between)\b/i.test(s)) return [];
  const parts = s.split(/\b(?:or|and|vs\.?|versus|than|compared (?:to|with)|with)\b|,/i);
  return [...new Set(parts.map((x) => macroRegion(` ${x.replace(/[?!.]+\s*$/, "").trim()} `)).filter((x): x is string => !!x))].slice(0, MOST_REGIONS);
}
const MOST_REGIONS = 6;

/**
 * Every region a request asks about when there is more than one, else none. "Was inflation higher in Kenya or in Ghana?" sent with
 * country=KE got Kenya alone (2026-12-29): the parameter holds one country, so it does not end what the question asks. Pure.
 */
export function regionsAsked(question: string, countryParam: string): string[] {
  const given = countryParam.split(/[,;/|&+]|\s(?:and|or|vs\.?|versus)\s/i).map((x) => countryCode(x)).filter((x): x is string => !!x);
  if (new Set(given).size > 1) return [...new Set(given)].slice(0, MOST_REGIONS);
  const asked = comparedRegions(question);
  if (asked.length < 2) return [];
  const one = countryCode(countryParam);
  return [...new Set([...(one ? [one] : []), ...asked])].slice(0, MOST_REGIONS);
}

const shown = (r: Reading): string => r.unit === "people" ? people(r.value!) : r.unit === "USD" ? dollars(r.value!) : `${figure(r)}%`;
const placed = (region: string): string => region === "EA" ? "the euro area" : region === "US" ? "the US" : region === "GB" ? "the United Kingdom" : regionNames.of(region) ?? region;

/** "Which has higher unemployment, Germany or France?" got Germany's figure alone (production, 2026-12-25). Pure. */
export function compareText(question: string, a: Reading, b: Reading): string {
  const [hi, lo] = a.value! >= b.value! ? [a, b] : [b, a];
  const low = /\b(?:lower|smaller|less)\b/i.test(question);
  // "Is unemployment higher in Germany or France?" asks which, not whether.
  const yesNo = /^\s*(?:is|are|was|were|does|did|do|has)\b/i.test(question) && (/\bthan\b/i.test(question) || !/\bor\b/i.test(question)) ? ((low ? lo : hi) === a ? "Yes: " : "No: ") : "";
  const at = (r: Reading): string => `${shown(r)} (${r.period_label ?? (r.frequency === "monthly" && r.period ? monthName(r.period) : r.period)}, ${r.source})`;
  const [first, second] = low ? [lo, hi] : [hi, lo];
  const lead = hi.value === lo.value ? `${LABEL[a.indicator]} is the same in ${placed(a.region)} and ${placed(b.region)}: ${at(a)} and ${at(b)}`
    : `${placed(first.region)} has the ${low ? "lower" : "higher"} ${LABEL[a.indicator]}: ${at(first)}, against ${at(second)} in ${placed(second.region)}`;
  return `${yesNo}${lead.charAt(0).toUpperCase()}${lead.slice(1)}.`;
}

export async function macroIndicators(question: string, indicatorParam = "", countryParam = "", yearParam = ""): Promise<MacroResult> {
  const regions = regionsAsked(question, countryParam);
  if (regions.length < 2) return oneRegion(question, indicatorParam, countryParam, yearParam);
  return joinRegions(question, await Promise.all(regions.map((c) => oneRegion(question, indicatorParam, c, yearParam))));
}

/** The answers for several regions as one: the comparison first, and every region without a figure named. Pure. */
export function joinRegions(question: string, results: MacroResult[]): MacroResult {
  const read = results.filter((r) => r.indicators.length);
  // Nothing was read anywhere: no statistic, no such period, or every publisher down. The first answer says which.
  if (!read.length) return { ...results[0]!, not_covered: [...new Set(results.flatMap((r) => r.not_covered))] };
  const all = read.flatMap((r) => r.indicators);
  const gaps = results.filter((r) => !r.indicators.length).map((r) => `no figure for ${placed(r.region ?? "")} is given, because ${r.verdict === "unknown" ? "its publisher did not answer" : "none is published here for that period or statistic"}`);
  const alike = all.every((r) => r.indicator === all[0]!.indicator && r.unit === all[0]!.unit) && all[0]!.indicator !== "policy_rate";
  const said = all.length === 2 && read.length === 2 && alike ? compareText(question, all[0]!, all[1]!) : oneSentence(all);
  const top = all.length > 2 && all.length === read.length && alike ? all.reduce((a, b) => (/\b(?:lowest|lower|smallest|least)\b/i.test(question) ? b.value! < a.value! : b.value! > a.value!) ? b : a) : null;
  const lead = top ? `${placed(top.region).replace(/^t/, "T")} has the ${/\b(?:lowest|lower|smallest|least)\b/i.test(question) ? "lowest" : "highest"} ${LABEL[top.indicator]} of those read; ${said[0]!.toLowerCase()}${said.slice(1)}` : said;
  const tails = read.map((r) => r.gap ?? "").filter(Boolean);
  return { region: read[0]!.region, regions: results.map((r) => r.region ?? ""), year: read[0]!.year, verdict: "reported",
    confidence: gaps.length ? 0.6 : Math.min(...read.map((r) => r.confidence)), indicators: all, not_covered: [...new Set(results.flatMap((r) => r.not_covered))],
    reason: `${gaps.length ? `${lead.replace(/\.$/, "")}; ${gaps.join("; ")}.` : lead}${tails.join("")}` };
}

async function oneRegion(question: string, indicatorParam: string, countryParam: string, yearParam: string): Promise<MacroResult> {
  const asked = indicatorsAsked(`${indicatorParam} ${question}`);
  const region = countryCode(countryParam) ?? macroRegion(question) ?? (asked.includes("policy_rate") && /\bfed\b/i.test(question) ? "US" : null);
  const year = yearAsked(question, yearParam);
  if (!asked.length || !region) {
    return { region, year, verdict: "unknown", confidence: 0, error: !asked.length ? "no_indicator" : "no_region", indicators: [], not_covered: [],
      reason: !asked.length
        ? "No macroeconomic statistic was named, so nothing was looked up. Name one, for example: What was the latest US CPI year-over-year print?"
        : "No country or region was named, so no statistic was looked up. Name one, for example the US, the euro area or Japan." };
  }
  // A stated past year is that year's annual WDI value, never the latest print substituted for it. The current
  // year has no annual value yet, and its latest print is a reading in that year, so it keeps the latest path.
  const per = periodAsked(question);
  if (per && per.kind !== "month") {
    const what = per.kind === "quarter" ? `The quarter "${per.label}" is not read here: only monthly and annual series are` : `${per.label} has not been published yet`;
    return { region, year, verdict: "not_covered", confidence: 0.9, error: "period_not_available", indicators: [], not_covered: [per.label],
      reason: `No figure is reported for ${per.label}. ${what}, and the latest figure is not given in place of the period asked.` };
  }
  const month = per?.kind === "month" ? per.ym : undefined;
  const past = !month && year !== null && year < new Date().getUTCFullYear() ? year : null;
  // A question that names the World Bank is answered from WDI, not from the national publisher's monthly print.
  const named = /\bworld\s+bank\b|\bWDI\b/i.test(question);
  const read = (i: Indicator): Promise<Reading | null> => (month ? readIndicator(i, region, month) : past ? worldBank(i, region, past)
    : named ? worldBank(i, region).then((r) => r ?? readIndicator(i, region)) : readIndicator(i, region));
  // A reading with no finite value counts as not retrieved: it printed "US CPI was NaN% year on year" (2026-11-25).
  const results = await Promise.all(asked.map((i) => read(i).then(
    (r) => ({ i, r: r && !Number.isFinite(r.value) ? undefined : r }), () => ({ i, r: undefined }))));
  const readings = results.flatMap((x) => (x.r ? [x.r] : []));
  const where = region === "EA" ? "the euro area" : regionNames.of(region) ?? region;
  const notCovered = results.filter((x) => x.r === null).map((x) => `${LABEL[x.i]} for ${where}${past ? ` in ${past}` : month ? ` in ${monthName(month)}` : ""}`);
  const down = results.filter((x) => x.r === undefined).map((x) => `${LABEL[x.i]} for ${where}`);
  const missing = month ? "has no monthly figure here (it was not published for that month, or this source has no monthly series for it)"
    : past ? "has no annual World Bank figure here (none is published yet, or the statistic has no annual WDI series)" : "is not read here";
  const tail = (notCovered.length ? ` The ${notCovered.join(" and ")} ${missing}.` : "") +
    (down.length ? ` The ${down.join(" and ")} could not be retrieved because its publisher did not answer.` : "");
  if (!readings.length) {
    return { region, year, verdict: down.length ? "unknown" : "not_covered", confidence: 0, error: down.length ? "upstream_unavailable" : "not_covered",
      indicators: [], not_covered: notCovered,
      // The cause leads: the bare "No figure is reported." read as a finding when the World Bank was slow (2026-12-03 audit).
      reason: down.length && !notCovered.length
        ? `No figure is reported because the publisher did not answer in time: the ${down.join(" and ")} could not be retrieved. This is an availability problem, not a finding that no figure exists.`
        : `No figure is reported.${tail}` };
  }
  return { region, year, verdict: "reported", confidence: down.length ? 0.6 : 0.95, indicators: readings, not_covered: notCovered, ...(tail ? { gap: tail } : {}),
    reason: `${oneSentence(readings)}${tail}` };
}
