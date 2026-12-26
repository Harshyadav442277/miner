/**
 * WEB_SEARCH answers read from a publisher's record instead of headlines, and two checks on a model-written sentence.
 * Found on production 2026-12-08: the Fed and ECB decisions came back as headlines that state no decision, "price of bitcoin in
 * 2020" as an unrelated headline, and "Will Apple release a foldable iPhone?" as "Yes, Apple will".
 */
import { knownAsset } from "./cryptoprice";

export interface Sourced { text: string; url: string }

const HEADERS = { "user-agent": "livecert-miner/1.0 (+https://miner-wine.vercel.app)" };
const MS = 2_500;
const day = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const pct = (n: number): string => `${n.toFixed(2)}%`;

/** Tried twice: the ECB's API took 8 s once and 0.6 s on the next request (2026-12-08). */
async function read(url: string): Promise<Response | null> {
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(MS) }).catch(() => null);
    if (r?.ok) return r;
  }
  return null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAY = new RegExp(`\\b(?:on|as\\s+of|for)?\\s*(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS.join("|")}),?\\s+(20\\d\\d)|(${MONTHS.join("|")})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d\\d)|(20\\d\\d-\\d\\d-\\d\\d))\\b`, "i");

/** The one past or present day a question names ("on 24 December 2026"), as YYYY-MM-DD, or null. Pure. */
export function dayAsked(question: string, now = new Date()): string | null {
  const m = String(question ?? "").match(DAY);
  if (!m) return null;
  const iso = m[7] ?? [m[3] ?? m[6], String(MONTHS.indexOf((m[2] ?? m[4])!.toLowerCase()) + 1).padStart(2, "0"), (m[1] ?? m[5])!.padStart(2, "0")].join("-");
  return Number.isNaN(Date.parse(iso)) || iso > now.toISOString().slice(0, 10) ? null : iso;
}

/**
 * The central bank whose rate or decision is asked for. News, forecasts, reasons and past years are left to the search; one day is
 * read ("the target range on 24 December 2026, and on which date did the latest change take effect?" got Forbes headlines).
 */
export function rateAsked(question: string, now = new Date()): "US" | "EA" | null {
  const q = dayAsked(question, now) ? String(question).replace(DAY, " ") : String(question ?? "");
  const bank = /\b(?:fed|federal\s+reserve|fomc)\b/i.test(q) ? "US" : /\b(?:ecb|european\s+central\s+bank)\b/i.test(q) ? "EA" : null;
  if (!bank || !/\b(?:rates?|decide[ds]?|decision)\b/i.test(q)) return null;
  const other = /\b(?:news|headlines?|why|will|would|next|predict\w*|forecast\w*|expect\w*|history|minutes|chair\w*|president|governor|reference|exchange|euro\s+rate|inflation|(?:19|20)\d{2})\b/i;
  return other.test(q) ? null : bank;
}

async function fedRate(on: string | null): Promise<Sourced | null> {
  const r = await read("https://markets.newyorkfed.org/api/rates/unsecured/effr/last/250.json");
  const rows = ((await r?.json().catch(() => null)) as { refRates?: Array<{ effectiveDate: string; targetRateFrom: number; targetRateTo: number }> } | null)?.refRates
    ?.filter((x) => !on || x.effectiveDate <= on);
  const now = rows?.[0];
  if (!rows || !now || typeof now.targetRateFrom !== "number") return null;
  const range = (x: { targetRateFrom: number; targetRateTo: number }): string => `${pct(x.targetRateFrom)} to ${pct(x.targetRateTo)}`;
  // Newest first: the first day with another range is the day before the present one began.
  const at = rows.findIndex((x) => x.targetRateTo !== now.targetRateTo);
  const since = at > 0
    ? `${rows[at]!.targetRateTo < now.targetRateTo ? "raised" : "lowered"} from ${range(rows[at]!)} as of ${day(rows[at - 1]!.effectiveDate)}`
    : `unchanged since at least ${day(rows[rows.length - 1]!.effectiveDate)}`;
  return { text: `${on ? `On ${day(on)} the` : "The"} Federal Reserve's federal funds target range ${on ? "was" : "is"} ${range(now)}, ${since}. Source: Federal Reserve Bank of New York.`,
    url: "https://www.newyorkfed.org/markets/reference-rates/effr" };
}

/** A key ECB rate, oldest first: "B" is the series of the dates it changed, "D" its level on each day. */
async function series(rate: string, freq: "B" | "D" = "B", on: string | null = null): Promise<Array<{ date: string; value: number }> | null> {
  const r = await read(`https://data-api.ecb.europa.eu/service/data/FM/${freq}.U2.EUR.4F.KR.${rate}.LEV?lastNObservations=${freq === "B" ? (on ? 12 : 2) : 1}${on ? `&endPeriod=${on}` : ""}&format=csvdata`);
  const lines = (await r?.text().catch(() => ""))?.trim().split(/\r?\n/) ?? [];
  const head = lines[0]?.split(",") ?? [];
  const d = head.indexOf("TIME_PERIOD");
  const v = head.indexOf("OBS_VALUE");
  if (d < 0 || v < 0 || lines.length < 2) return null;
  const out = lines.slice(1).map((l) => l.split(",")).map((c) => ({ date: c[d]!, value: Number(c[v]) }));
  return out.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Number.isFinite(x.value)) ? out : null;
}

async function ecbRates(on: string | null): Promise<Sourced | null> {
  const [dfr, mro, daily] = await Promise.all([series("DFR", "B", on), series("MRR_FR", "B", on), series("DFR", "D", on)]);
  const url = "https://data.ecb.europa.eu/main-figures/ecb-interest-rates-and-exchange-rates/key-ecb-interest-rates";
  const now = dfr?.[dfr.length - 1];
  if (!dfr || !now) {
    const today = daily?.[daily.length - 1];
    return today ? { text: `The ECB deposit facility rate is ${pct(today.value)} as of ${day(today.date)}. Source: European Central Bank.`, url } : null;
  }
  const before = dfr[dfr.length - 2];
  const moved = before && before.value !== now.value ? `, ${before.value < now.value ? "raised" : "lowered"} from ${pct(before.value)}` : ", last set";
  const main = mro?.[mro.length - 1];
  return { text: `${on ? `On ${day(on)} the` : "The"} ECB deposit facility rate ${on ? "was" : "is"} ${pct(now.value)}${moved} with effect from ${day(now.date)}.${main ? ` The main refinancing rate ${on ? "was" : "is"} ${pct(main.value)}.` : ""} Source: European Central Bank.`, url };
}

export const rateAnswer = (bank: "US" | "EA", on: string | null = null): Promise<Sourced | null> => (bank === "US" ? fedRate(on) : ecbRates(on)).catch(() => null);

const CURRENCIES: Array<[RegExp, string, string]> = [[/\b(?:australian\s+dollar|AUD)\b/i, "AUD", "Australian dollar"], [/\b(?:canadian\s+dollar|CAD)\b/i, "CAD", "Canadian dollar"],
  [/\b(?:pound|sterling|GBP)\b/i, "GBP", "pound sterling"], [/\b(?:yen|JPY)\b/i, "JPY", "Japanese yen"], [/\b(?:swiss\s+franc|CHF)\b/i, "CHF", "Swiss franc"],
  [/\b(?:yuan|renminbi|CNY)\b/i, "CNY", "Chinese yuan"], [/\b(?:indian\s+rupee|INR)\b/i, "INR", "Indian rupee"], [/\b(?:US\s+dollar|U\.S\.\s+dollar|dollar|USD)\b/i, "USD", "US dollar"]];

/** The ECB's euro reference rate for a currency on the day asked, or the latest. Null when it is not asked or not read. */
export async function referenceRate(question: string, now = new Date()): Promise<Sourced | null> {
  const q = String(question ?? "");
  if (!/\b(?:ECB|European\s+Central\s+Bank)\b/i.test(q) || !/\breference\s+rate/i.test(q)) return null;
  const c = CURRENCIES.find(([re]) => re.test(q));
  const on = dayAsked(q, now);
  if (!c || (!on && /\b20\d\d\b/.test(q))) return null;
  const end = on ?? now.toISOString().slice(0, 10);
  const r = await read(`https://data-api.ecb.europa.eu/service/data/EXR/D.${c[1]}.EUR.SP00.A?startPeriod=${new Date(Date.parse(end) - 10 * 86_400_000).toISOString().slice(0, 10)}&endPeriod=${end}&format=csvdata`);
  const lines = (await r?.text().catch(() => ""))?.trim().split(/\r?\n/) ?? [];
  const head = lines[0]?.split(",") ?? [];
  const last = lines[lines.length - 1]?.split(",") ?? [];
  const date = last[head.indexOf("TIME_PERIOD")] ?? "";
  const value = last[head.indexOf("OBS_VALUE")] ?? "";
  if (lines.length < 2 || !/^\d{4}-\d\d-\d\d$/.test(date) || !(Number(value) > 0)) return null;
  const missing = on && date !== on ? ` No rate is published for ${day(on)}; this is the last one before it.` : "";
  return { text: `The ECB euro foreign exchange reference rate for the ${c[2]} on ${day(date)} was ${value}: 1 euro = ${value} ${c[1]}.${missing} Source: European Central Bank.`,
    url: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" };
}

const dollars = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : n >= 1 ? 2 : 6 })}`;

/** "The price of bitcoin in 2020": that year's open, close and range from daily candles. Null unless a whole past year is read. */
export async function yearPriceAnswer(question: string, now = new Date()): Promise<Sourced | null> {
  const q = String(question ?? "");
  const year = Number(q.match(/\b(?:in|during|for|of)\s+(20[12]\d)\b/i)?.[1]);
  if (!(year < now.getUTCFullYear()) || !/\bprice|worth|trad(?:ed|ing)\b/i.test(q) || /\b(?:will|predict\w*|forecast\w*|why|news|target)\b/i.test(q)) return null;
  // A month or a day is a narrower question than the year.
  if (/\b(?:jan|feb|mar|apr|june?|july?|aug|sep|oct|nov|dec)[a-z]*\.?\s+(?:\d|20)|\b20\d\d-\d\d|\b(?:end|start|beginning)\s+of\b/i.test(q)) return null;
  const asset = knownAsset(q);
  if (!asset) return null;
  const first = Date.UTC(year, 0, 1) / 1000;
  const last = Date.UTC(year, 11, 31) / 1000;
  const url = `https://www.bitstamp.net/api/v2/ohlc/${asset.symbol.toLowerCase()}usd/?step=86400&limit=366&start=${first}&end=${last}`;
  const r = await read(url);
  const all = ((await r?.json().catch(() => null)) as { data?: { ohlc?: Array<Record<string, string>> } } | null)?.data?.ohlc ?? [];
  const rows = all.filter((x) => Number(x.timestamp) >= first && Number(x.timestamp) <= last);
  // A coin listed part-way through the year has no figure for the year.
  if (!rows.length || Number(rows[0]!.timestamp) > first + 2 * 86_400 || Number(rows[rows.length - 1]!.timestamp) < last - 2 * 86_400) return null;
  const high = Math.max(...rows.map((x) => Number(x.high)));
  const low = Math.min(...rows.map((x) => Number(x.low)).filter((n) => n > 0));
  const open = Number(rows[0]!.open);
  const close = Number(rows[rows.length - 1]!.close);
  if (![high, low, open, close].every((n) => Number.isFinite(n) && n > 0)) return null;
  return { text: `In ${year}, ${asset.name} (${asset.symbol}) traded between ${dollars(low)} and ${dollars(high)} on Bitstamp, opening the year at ${dollars(open)} and closing it at ${dollars(close)}.`, url };
}

/** A sentence that settles the future itself: "Yes, …", or "will" with nobody quoted for it. */
export function predicts(sentence: string): boolean {
  return /^(?:yes|no)\b/i.test(sentence) ||
    (/\bwill\b/i.test(sentence) && !/\b(?:report\w*|expect\w*|plan\w*|announc\w*|says?|said|according|could|may|might|rumou?r\w*|forecast\w*)\b/i.test(sentence));
}

/** A sentence whose content is that the answer was not found. */
export function saysNothing(sentence: string): boolean {
  return /\b(?:sources?|reports?|articles?|passages?|text|information|results?)\b[^.]{0,60}\b(?:do(?:es)?\s+not|don['’]t|doesn['’]t)\s+(?:state|say|specify|mention|name|give|provide|include|contain|list)\b|\bbut\s+no\s+[\w\s]{0,30}\bis\s+(?:mentioned|given|stated)\b/i.test(sentence);
}
