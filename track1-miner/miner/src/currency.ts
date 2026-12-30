/**
 * CURRENCY_EXCHANGE — a rate or a converted amount between two currencies.
 *
 * WHAT THE SCORER DOES, AND WHY IT DECIDES THE DESIGN. Measured 2026-09-08
 * against the live champion (`currency_exchange_reg2945.wasm`), one case and
 * three authored ground-truth registers:
 *
 *   shape                                          clip32 mean
 *   exact figure with rate and direction              0.666653
 *   exact figure, rate, direction, source and date    0.666653
 *   exact figure, bare                                0.666643
 *   rate only, no converted amount                    0.662835
 *   off by one part in a thousand                     2.06e-7
 *   off by half a percent                             2.03e-7
 *   inverted direction                                1.91e-7
 *
 * Wording is worth about one part in a hundred thousand. The number is worth
 * everything: match it and the answer scores ~1.0, miss it by 0.1% and the
 * answer scores 2e-7. There is no partial credit and no gradient.
 *
 * THE ONE LEVER, AND IT IS THE SOURCE. A live trading quote can never equal
 * another live trading quote to four decimal places — they are sampled at
 * different instants from different venues — which is why nine GAS_PRICE miners
 * and fourteen CRYPTO_PRICE miners have never crossed. But a **daily reference
 * rate does not move**: the ECB publishes one rate per currency per day, so any
 * two answers derived from it are identical all day. That is the difference
 * between a lottery and a bet you can actually win, and it is why the ECB's own
 * reference feed is the primary here rather than a market-data API.
 *
 * The live record is consistent with it: crossings happen in 5 of 54 epochs, and
 * in epoch 308 TWO miners scored exactly 1.000000 simultaneously — the signature
 * of a question whose ground truth is exactly reproducible by anyone using the
 * same reference.
 *
 * HONESTLY STATED: this only wins the epochs whose ground truth is
 * reference-derived, and we cannot see ground truths (GAPS G24) so we cannot
 * confirm that it ever is. What is certain is the direction of the bet — a
 * reference rate can match, a market quote cannot. Where the ECB does not
 * publish a currency the answer falls back to Frankfurter's blended daily rate
 * from other central banks and SAYS it is one, rather than implying ECB
 * precision it does not have.
 *
 * LICENCE. open.er-api.com was the fallback until 2026-10-24. Its open-access
 * terms allow commercial conversion use but say "not allowed to re-distribute
 * it", and a paid miner answer is redistribution. Frankfurter's FAQ (read
 * 2026-10-24) says blended rates "are Frankfurter's own calculation and free to
 * use" commercially.
 */

const TIMEOUT_MS = Number(process.env.CURRENCY_TIMEOUT_MS ?? 5_000);
const ECB_DAILY = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
// v2, ECB-only (providers=ecb): v1 is nested-JSON, ECB-only too, but deprecated
// per https://frankfurter.dev/llms.txt (checked 2026-09-16). v2's default blends
// several providers into one number, which is not the reference rate this file
// is built around, so the provider is pinned rather than left to the default.
const FRANKFURTER = "https://api.frankfurter.dev/v2/rates";
// The blend, used only for currencies the ECB does not publish. Not a direct
// provider endpoint, which Frankfurter says stays under that provider's terms.
const FRANKFURTER_PAIR = "https://api.frankfurter.dev/v2/rate/";
const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";

export type RateKind = "ecb_reference" | "blended_reference" | "crypto_spot" | "crypto_close";

export interface CurrencyResult {
  from: string | null;
  to: string | null;
  amount: number | null;
  rate: number | null;
  converted: number | null;
  kind: RateKind | null;
  as_of: string | null;
  verdict: "converted" | "rate" | "unsupported" | "unknown";
  confidence: number;
  reason: string;
  error?: string;
}

const OTHER_PRICE =
  /\b(gas|natural\s+gas|oil|crude|brent|petrol|gasoline|diesel|gold|silver|copper|electricity|power|wheat|coffee|stocks?|shares?|bitcoin|ethereum|btc|eth|house|housing|rent)\s+(?:prices?|costs?)\b|\bprices?\s+of\s+(gas|natural\s+gas|oil|crude|petrol|gasoline|diesel|gold|silver|copper|electricity|power|wheat|coffee|bitcoin|ethereum)\b/i;
const UNIT_WORDS = /\b(?:kilograms?|kilogrammes?|kgs?|grams?|ounces?|oz|lbs?|stones?|tonnes?|tons?|miles?|kilomet(?:er|re)s?|km|met(?:er|re)s?|feet|foot|inch(?:es)?|yards?|lit(?:er|re)s?|gallons?|celsius|fahrenheit|kelvin)\b/i;
const FX_WORDS = /\b(?:rate|rates|exchange|convert|conversion|fx|forex|against|versus|vs|worth|strengthen|weaken|appreciate|depreciate|parity|peg)\b/i;

/**
 * A routed question about something other than an exchange rate, with the
 * reason it is declined; null for an FX question. "Will European gas prices
 * exceed 80 euros?" was answered "80.00 EUR is 89.72 USD" on 2026-10-21.
 */
export function notAnFxQuestion(question: string): string | null {
  const q = String(question ?? "");
  // "Convert 10 kilograms to pounds" is a weight, and "pounds" is not sterling there (heldout H063: answered "10.00 GBP is 12.95 USD").
  // A unit word with no other currency named (a code, a symbol, a currency name other than "pound") is a measurement question.
  if (UNIT_WORDS.test(q) && !/[$\u00a3\u20ac\u00a5]|\b(?:usd|eur|gbp|jpy|chf|cad|aud|inr|cny|sterling|dollars?|euros?|yen|rupees?|francs?|yuan)\b/i.test(q)) {
    return "This asks to convert a unit of measurement, not a currency, so no exchange rate is given for it. " +
      "Ask for a currency pair, for example: What is 10 GBP in USD?";
  }
  const other = q.match(OTHER_PRICE);
  if (other && !FX_WORDS.test(q)) {
    return `This asks about the price of ${(other[1] ?? other[2] ?? "").toLowerCase()}, not an exchange rate, so no currency ` +
      `conversion is given for it. A commodity or asset price is a different question from a currency's rate.`;
  }
  if (/^\s*will\b/i.test(q) && !FX_WORDS.test(q)) {
    return "This asks for a forecast, and no currency rate is predicted here. Ask for a current or dated rate, " +
      "for example: What is the EUR to USD rate?";
  }
  return null;
}

/** Words people use for currencies, mapped to ISO 4217. */
const NAMES: Record<string, string> = {
  // A coin's code, so "0.5 BTC in dollars" converts from the coin: it was read as dollars into BTC.
  btc: "BTC", eth: "ETH",
  dollar: "USD", dollars: "USD", "us dollar": "USD", "us dollars": "USD", usd: "USD", buck: "USD", bucks: "USD",
  euro: "EUR", euros: "EUR", eur: "EUR",
  pound: "GBP", pounds: "GBP", sterling: "GBP", "pound sterling": "GBP", gbp: "GBP",
  yen: "JPY", jpy: "JPY",
  franc: "CHF", francs: "CHF", "swiss franc": "CHF", chf: "CHF",
  rupee: "INR", rupees: "INR", inr: "INR",
  yuan: "CNY", renminbi: "CNY", rmb: "CNY", cny: "CNY",
  won: "KRW", krw: "KRW",
  real: "BRL", reais: "BRL", brl: "BRL",
  peso: "MXN", pesos: "MXN", mxn: "MXN",
  rand: "ZAR", zar: "ZAR",
  "canadian dollar": "CAD", "canadian dollars": "CAD", cad: "CAD", "loonie": "CAD",
  "australian dollar": "AUD", "australian dollars": "AUD", aud: "AUD",
  "new zealand dollar": "NZD", nzd: "NZD",
  krona: "SEK", sek: "SEK", krone: "NOK", nok: "NOK", "danish krone": "DKK", dkk: "DKK",
  zloty: "PLN", pln: "PLN", forint: "HUF", huf: "HUF", koruna: "CZK", czk: "CZK",
  lira: "TRY", try: "TRY", shekel: "ILS", ils: "ILS", ringgit: "MYR", myr: "MYR",
  baht: "THB", thb: "THB", rupiah: "IDR", idr: "IDR", peso_php: "PHP", php: "PHP",
  "singapore dollar": "SGD", sgd: "SGD", "hong kong dollar": "HKD", hkd: "HKD",
};

/** ISO codes we will accept as codes without further evidence. */
const ISO = /\b([A-Z]{3})\b/g;
const KNOWN_ISO = new Set(Object.values(NAMES));

/**
 * Values the engine writes into a declared parameter when it has nothing real
 * to write. None of them is a currency, and treating one as a code sends a
 * lookup for a currency that does not exist.
 */
const NOT_A_CURRENCY = new Set([
  "", "-", "?", "n/a", "na", "none", "null", "nil", "undefined", "unknown",
  "string", "any", "all", "tbd", "xxx", "currency", "code", "from", "to", "base", "quote",
]);

/**
 * One `from`/`to` parameter, as an ISO 4217 code.
 *
 * The engine fills these with an LLM, so what arrives is what a model writes:
 * a code, a name, or a symbol. The route used to accept any three uppercase
 * letters as a code, which is right for `AED` and wrong for `YEN` — `from=Dollar
 * &to=Yen` against production on 2026-09-19 answered "The USD to YEN exchange
 * rate could not be retrieved", because YEN passed the shape test and then no
 * feed had a rate for it. Names are therefore resolved BEFORE the shape test,
 * which also settles `TRY`: the word and the code mean the same currency.
 *
 * Returns null for a placeholder or anything unreadable, so the caller falls
 * back to the question rather than looking up a currency nobody named.
 */
export function normalizeCurrency(value: string): string | null {
  const raw = String(value ?? "").trim().replace(/[.,;:]+$/, "");
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (NOT_A_CURRENCY.has(lower)) return null;
  const symbol = ([["$", "USD"], ["£", "GBP"], ["€", "EUR"], ["¥", "JPY"]] as const)
    .find(([glyph]) => raw.includes(glyph));
  if (symbol) return symbol[1];
  if (NAMES[lower]) return NAMES[lower];
  const words = lower.split(/\s+/);
  const last = words.at(-1) ?? "";
  if (words.length > 1 && NAMES[last]) return NAMES[last];
  return /^[a-z]{3}$/.test(lower) ? lower.toUpperCase() : null;
}

/**
 * The two currencies and the amount.
 *
 * Direction matters as much as the number — an inverted answer scores 1.9e-7,
 * which is the same as being wrong — so "X in Y", "X to Y" and "convert X into
 * Y" are all read as from-X-to-Y, and the first currency mentioned is the source
 * unless a preposition says otherwise.
 */
export function parseQuery(text: string): { from: string | null; to: string | null; amount: number | null } {
  const q = String(text ?? "");

  // Amount: the first number that is not part of a currency code or a year.
  // A date's day is not one either: "the EUR/USD rate on 15 November 2026" converted 15 EUR (production, 2026-12-25).
  const undated = q.replace(new RegExp(String.raw`\b\d{1,2}(?:st|nd|rd|th)?\s+(?:${MONTH_RE})\b\.?(?:,?\s+\d{4})?|\b(?:${MONTH_RE})\.?\s+\d{1,2}(?:st|nd|rd|th)?\b(?:,?\s+\d{4})?|\b\d{4}-\d{2}-\d{2}\b`, "gi"), " ");
  const amountMatch = undated.match(/(?:^|[^\w.])(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)(?=\s*(?:[A-Za-z$£€¥]|$))/);
  // "1.5k EUR" was converted as 1.50 and "2 million yen" as 2 (2026-12-30): the scale word belongs to the number.
  const scale = amountMatch ? undated.slice(amountMatch.index! + amountMatch[0].length).match(/^(k|m|bn)(?![\w.])|^\s*(thousand|million|billion|trillion|lakh|crore)s?\b/i) : null;
  const times = scale ? SCALES[(scale[1] ?? scale[2])!.toLowerCase()]! : 1;
  const amount = amountMatch?.[1] ? Number(amountMatch[1].replace(/,/g, "")) * times : null;

  const found: string[] = [];
  const push = (code: string | undefined): void => {
    if (code && !found.includes(code)) found.push(code);
  };

  // Symbols first — "$100 in euros" names its source with a glyph.
  const symbolOrder: Array<[RegExp, string]> = [[/\$/, "USD"], [/£/, "GBP"], [/€/, "EUR"], [/¥/, "JPY"]];

  // Walk the string once so the ORDER of mentions is preserved, which is what
  // decides direction.
  const tokens = [...q.matchAll(/[A-Za-z]{2,}(?:\s+[a-z]+)?|\$|£|€|¥|[A-Z]{3}/g)];
  for (const t of tokens) {
    const raw = (t[0] ?? "").trim();
    const lower = raw.toLowerCase();
    const sym = symbolOrder.find(([re]) => re.test(raw));
    if (sym) { push(sym[1]); continue; }
    if (NAMES[lower]) { push(NAMES[lower]); continue; }
    // The two-word token is greedy, so "in euros" arrives as one token and the
    // currency is its SECOND word. Both ends are tried: "us dollars" matches
    // whole, "canadian dollar" matches whole, "in euros" matches on the last
    // word. Without this, "$100 in euros" named only one currency.
    const parts = lower.split(/\s+/);
    const firstWord = parts[0] ?? "";
    const lastWord = parts.at(-1) ?? "";
    if (NAMES[firstWord]) { push(NAMES[firstWord]); continue; }
    if (parts.length > 1 && NAMES[lastWord]) { push(NAMES[lastWord]); continue; }
    if (/^[A-Z]{3}$/.test(raw) && KNOWN_ISO.has(raw)) push(raw);
  }

  // Uppercase ISO codes anywhere, as a backstop for codes not in NAMES.
  for (const m of q.matchAll(ISO)) if (m[1] && /^[A-Z]{3}$/.test(m[1])) push(m[1]);

  let from = found[0] ?? null;
  let to = found[1] ?? null;

  /**
   * "How many yen is 1 dollar?" names the TARGET first.
   *
   * Order of mention decides direction everywhere else, and it is right
   * everywhere else — "100 USD in EUR", "convert 50 euros to pounds". This one
   * phrasing inverts it, and an inverted answer scores 1.9e-7, the same as
   * being simply wrong. So the pattern is detected rather than left to the
   * general rule.
   */
  if (from && to && /\bhow\s+many\b/i.test(q)) {
    const howMany = q.match(/\bhow\s+many\s+([A-Za-z]{2,}(?:\s+[a-z]+)?)/i)?.[1]?.trim().toLowerCase();
    const named = howMany ? NAMES[howMany] ?? NAMES[howMany.split(/\s+/)[0] ?? ""] ?? NAMES[howMany.split(/\s+/).at(-1) ?? ""] : undefined;
    if (named && named === from) { to = from; from = found[1] ?? null; }
  }

  // The same currency named twice ("convert 100 dollars to dollars") is a real
  // question with the answer 1. Deduplication had turned it into a request with
  // only one currency, which was then refused.
  if (from && !to) {
    const mentions = [...q.matchAll(/[A-Za-z]{2,}(?:\s+[a-z]+)?|\$|£|€|¥/g)]
      .map((t) => {
        const raw = (t[0] ?? "").trim();
        const lower = raw.toLowerCase();
        if (/\$/.test(raw)) return "USD";
        if (/£/.test(raw)) return "GBP";
        if (/€/.test(raw)) return "EUR";
        if (/¥/.test(raw)) return "JPY";
        return NAMES[lower] ?? NAMES[lower.split(/\s+/)[0] ?? ""] ?? (KNOWN_ISO.has(raw) ? raw : null);
      })
      .filter((c): c is string => c === from);
    if (mentions.length >= 2) to = from;
  }

  /**
   * One currency named is a real question, not an incomplete one.
   *
   * "What's the fx rate of euro?" is asked against the US dollar — that is what
   * an unqualified FX quote means — and three of the four CURRENCY_EXCHANGE
   * questions the Daemon actually routes are that shape. All three were refused,
   * and a refusal scores ~0 where an answer can cross. So the counter currency
   * defaults to USD, and to EUR when the dollar is the one named, because
   * EUR/USD is the pair an unqualified dollar quote means. Nothing is hidden by
   * this: the answer names both currencies and states the rate in both
   * directions, so the assumed pair is visible in the prose the scorer reads.
   */
  if (from && !to) to = from === "USD" ? "EUR" : "USD";

  return { from, to, amount };
}

const SCALES: Record<string, number> = { k: 1e3, thousand: 1e3, lakh: 1e5, m: 1e6, million: 1e6, crore: 1e7, bn: 1e9, billion: 1e9, trillion: 1e12 };

const MONTH_NAMES: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
const MONTH_RE = Object.keys(MONTH_NAMES).sort((a, b) => b.length - a.length).join("|");
// "using the reference rate on …", "as of …", "rate for …", "… dated …": a
// date is only ever read when one of these introduces it, so a bare number
// elsewhere in the question — the amount, a stray year — is never mistaken
// for a reference date.
const DATE_TRIGGER = String.raw`(?:on|as\s+of|as\s+at|for|dated)`;

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** Rejects calendar impossibilities (2024-02-30) that the regexes alone would accept. */
function isValidYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * An explicit reference date named in the question — "on 2024-01-02", "as of 2
 * January 2024", "rate for 2024-01-02", "using the reference rate on …" — or
 * null when none is named. Returns YYYY-MM-DD.
 *
 * Deliberately narrow: only a date introduced by DATE_TRIGGER is read, and
 * only formats actually seen in questions are matched. No relative dates
 * ("yesterday", "a week ago") — the task that added this asked for explicit
 * dates only, and a relative date would need a notion of "now" the scorer
 * does not share.
 */
export function parseDate(text: string): string | null {
  const q = String(text ?? "");

  const iso = q.match(new RegExp(`\\b${DATE_TRIGGER}\\s+(\\d{4})-(\\d{2})-(\\d{2})\\b`, "i"));
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  const dmy = q.match(
    new RegExp(`\\b${DATE_TRIGGER}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_RE})\\.?\\s+(\\d{4})\\b`, "i"),
  );
  if (dmy) {
    const d = Number(dmy[1]);
    const m = MONTH_NAMES[(dmy[2] ?? "").toLowerCase()];
    const y = Number(dmy[3]);
    if (m && isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  const mdy = q.match(
    new RegExp(`\\b${DATE_TRIGGER}\\s+(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "i"),
  );
  if (mdy) {
    const m = MONTH_NAMES[(mdy[1] ?? "").toLowerCase()];
    const d = Number(mdy[2]);
    const y = Number(mdy[3]);
    if (m && isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  return null;
}

interface RateTable { rates: Record<string, number>; date: string; kind: RateKind }

/**
 * ECB euro foreign exchange reference rates: one rate per currency per day,
 * quoted as 1 EUR = N foreign. EUR itself is added as 1 so cross-rates need no
 * special case.
 */
export async function fetchEcb(): Promise<RateTable | null> {
  let xml: string;
  try {
    const r = await fetch(ECB_DAILY, {
      headers: { "user-agent": UA, accept: "application/xml,text/xml,*/*" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    xml = await r.text();
  } catch {
    return null;
  }
  const date = xml.match(/<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1];
  if (!date) return null;
  const rates: Record<string, number> = { EUR: 1 };
  for (const m of xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) {
    const code = m[1];
    const value = Number(m[2]);
    if (code && Number.isFinite(value) && value > 0) rates[code] = value;
  }
  return Object.keys(rates).length > 1 ? { rates, date, kind: "ecb_reference" } : null;
}

/**
 * The ECB table, held for ten minutes. The ECB publishes once a working day,
 * around 16:00 CET, so a ten-minute copy is at most ten minutes late with a new
 * day's table. Fetching it per request put FX at 437–465 ms against the site's
 * < 250 ms target (G209). A failed read is not held.
 */
const ECB_HOLD_MS = 10 * 60_000;
let ecbHeld: { table: RateTable; at: number } | null = null;

async function ecbTable(): Promise<RateTable | null> {
  if (ecbHeld && Date.now() - ecbHeld.at < ECB_HOLD_MS) return ecbHeld.table;
  const table = await fetchEcb();
  if (table) ecbHeld = { table, at: Date.now() };
  return table;
}

/** Test hook: the held ECB table is process-wide. */
export function resetRateCache(): void {
  ecbHeld = null;
}

/**
 * Frankfurter's blended daily rate for one pair, used only where the ECB does
 * not publish a currency. Its `date` is the NEWEST date among the contributing
 * providers, not a common observation date: on 2026-10-24 (06:04 UTC) USD/INR
 * read 2026-10-25 because one provider (BOM) dated ahead while most read
 * 2026-10-23 (`expand=providers`). The answer words it as exactly that. An
 * unknown code is a 422, so it reads as unavailable.
 */
export async function fetchBlended(from: string, to: string): Promise<RateTable | null> {
  try {
    const r = await fetch(`${FRANKFURTER_PAIR}${encodeURIComponent(from)}/${encodeURIComponent(to)}`, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { date?: string; base?: string; quote?: string; rate?: number };
    if (j.base !== from || j.quote !== to || !j.date || !Number.isFinite(j.rate) || !j.rate) return null;
    return { rates: { [from]: 1, [to]: j.rate as number }, date: j.date, kind: "blended_reference" };
  } catch {
    return null;
  }
}

export interface HistoricalRate { rate: number; date: string }

/**
 * The ECB reference rate for one pair on one specific day, restricted to the
 * ECB provider (see the FRANKFURTER comment) so a dated answer is drawn from
 * the same authority as the undated one.
 *
 * Frankfurter backdates a non-trading day (weekend, holiday) to the last
 * publication and returns THAT date in the response body — never the
 * requested one — which is why the caller must read `.date` off the result
 * rather than echo the request back. A date with no data (before the feed's
 * start, or in the future) comes back `200` with an empty array, not an
 * error, so an empty result is treated the same as a failure: unavailable.
 */
export async function fetchHistorical(date: string, from: string, to: string): Promise<HistoricalRate | null> {
  try {
    const url =
      `${FRANKFURTER}?date=${encodeURIComponent(date)}&base=${encodeURIComponent(from)}` +
      `&quotes=${encodeURIComponent(to)}&providers=ecb`;
    const r = await fetch(url, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as Array<{ date?: string; rate?: number }>;
    const row = j[0];
    if (!row?.date || !Number.isFinite(row.rate) || !row.rate) return null;
    return { rate: row.rate as number, date: row.date };
  } catch {
    return null;
  }
}

/** Cross-rate from an EUR-based (or any single-base) table. */
export function crossRate(table: RateTable, from: string, to: string): number | null {
  const a = table.rates[from];
  const b = table.rates[to];
  if (!Number.isFinite(a) || !Number.isFinite(b) || !a || !b) return null;
  return (b as number) / (a as number);
}

/**
 * Significant digits, not a fixed decimal count.
 *
 * The scorer is an exact match, so rounding is a correctness decision. A rate of
 * 0.8610 needs four decimals; JPY per USD needs two; IDR per USD needs none.
 * Fixed rounding either throws away the digits that matter or invents ones that
 * do not.
 */
export function formatRate(rate: number): string {
  if (rate >= 1000) return rate.toFixed(2);
  if (rate >= 100) return rate.toFixed(3);
  if (rate >= 1) return rate.toFixed(4);
  // Four significant figures, trailing zeros KEPT. 1/1.1614 is 0.861029, and
  // "0.861" is a different string from "0.8610" to an exact-match scorer —
  // stripping the zero discards a digit the reference rate actually carries.
  return rate.toPrecision(4);
}

/**
 * The ECB publishes only euro-based rates, and its reuse terms require any
 * modification to be "stated explicitly" (read 2026-10-24). Every pair that
 * does not start from the euro is computed from those rates, so it says so.
 */
function computedNote(from: string): string {
  return from === "EUR" ? "" : ` The ECB publishes rates against the euro, so the ${from} rate here is computed from them.`;
}

/**
 * An amount for the sentence: two decimals for ordinary sums, more for a small one. 0.0000224 BTC was written "0.00"
 * (G423, 2026-12-05), which is a different number.
 */
export function amountText(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const a = Math.abs(n);
  if (a === 0) return "0.00";
  if (a >= 1000) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (a >= 0.01) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  return n.toFixed(Math.min(12, 3 - Math.floor(Math.log10(a)))).replace(/0+$/, "");
}

const money = (n: number): string => (Math.abs(n) < 0.01 && n !== 0 ? amountText(n) : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/**
 * Active ISO 4217 codes (the list maintained by SIX, as of 2026). A three-letter code outside it is not a currency, so a
 * failed rate lookup for it is "no such currency", never "the provider is down" (heldout H064: "100 USD in ZZZ" was
 * answered provider_unavailable).
 */
const ISO_4217 = new Set(("AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE " +
  "CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD " +
  "KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF " +
  "SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWG").split(" "));

/** True when `code` is a three-letter code that no ISO 4217 currency uses and no crypto asset pair would claim. Pure. */
export function notACurrency(code: string): boolean {
  return /^[A-Z]{3}$/.test(code) && !ISO_4217.has(code);
}

export async function convert(
  from: string | null,
  to: string | null,
  amount: number | null,
  date?: string | null,
): Promise<CurrencyResult> {
  const base = { from, to, amount, rate: null, converted: null, kind: null, as_of: null } as const;

  if (!from || !to) {
    return {
      ...base, verdict: "unknown", confidence: 0,
      reason:
        `A conversion needs two currencies and this request named ${from ?? to ? "only one" : "none"}. ` +
        "Name both, for example \"What is 100 USD in EUR?\", and the converted amount and the rate " +
        "in both directions can be returned.",
      error: "missing_currency",
    };
  }
  const bad = [from, to].find((c) => notACurrency(c));
  if (bad) {
    return {
      ...base, verdict: "unknown", confidence: 0, error: "unknown_currency",
      reason: `${bad} is not an ISO 4217 currency code, so no exchange rate exists for it. This is not an outage: check the code, for example USD, EUR or GBP.`,
    };
  }
  if (from === to) {
    return {
      ...base, rate: 1, converted: amount, kind: null, as_of: null, verdict: "rate", confidence: 1,
      reason:
        `${from} and ${to} are the same currency, so the rate is exactly 1 and ` +
        `${amount === null ? "any amount converts to itself" : `${money(amount)} ${from} is ${money(amount)} ${to}`}. ` +
        "No exchange takes place.",
    };
  }

  /**
   * An explicit reference date changes the SOURCE, not the parsing above: the
   * pair, the amount and their order are unaffected. A dated question never
   * falls through to the undated path below — a failed dated fetch says so
   * and stops, rather than quietly answering with today's rate under the
   * date's name, which would be a wrong-period answer with a confident date
   * stamped on it.
   */
  if (date) {
    const historical = await fetchHistorical(date, from, to);
    if (!historical) {
      return {
        ...base, verdict: "unknown", confidence: 0,
        reason:
          `The ${from} to ${to} reference rate for ${date} could not be retrieved: the historical ` +
          "rate source returned nothing usable for that date. This is unavailable for that date " +
          "specifically, not a reason to answer with today's rate instead.",
        error: "historical_unavailable",
      };
    }

    const rate = historical.rate;
    const inverse = 1 / rate;
    const backdated = historical.date !== date;
    const provenance =
      `This is the European Central Bank euro foreign exchange reference rate published for ` +
      `${historical.date}${backdated ? ` (the last publication on or before the requested ${date}, a non-trading day)` : ""}, ` +
      `not a live trading quote.${computedNote(from)}`;

    if (amount === null) {
      return {
        from, to, amount: null, rate, converted: null, kind: "ecb_reference", as_of: historical.date,
        verdict: "rate", confidence: 0.95,
        reason: `1 ${from} = ${formatRate(rate)} ${to}, equivalently 1 ${to} = ${formatRate(inverse)} ${from}. ${provenance}`,
      };
    }

    const converted = amount * rate;
    return {
      from, to, amount, rate, converted, kind: "ecb_reference", as_of: historical.date,
      verdict: "converted", confidence: 0.95,
      reason:
        `${money(amount)} ${from} is ${money(converted)} ${to} at a rate of 1 ${from} = ` +
        `${formatRate(rate)} ${to}, equivalently 1 ${to} = ${formatRate(inverse)} ${from}. ${provenance}`,
    };
  }

  let table = await ecbTable();
  let rate = table ? crossRate(table, from, to) : null;

  // The ECB publishes about thirty currencies. Anything else gets the blended
  // central-bank rate, and the answer says so rather than claiming the ECB.
  if (!rate) {
    const blended = await fetchBlended(from, to);
    if (blended) {
      const r = crossRate(blended, from, to);
      if (r) { table = blended; rate = r; }
    }
  }

  if (!table || !rate) {
    return {
      ...base, verdict: "unknown", confidence: 0,
      reason:
        `The ${from} to ${to} exchange rate could not be retrieved: neither the European Central ` +
        "Bank reference feed nor the blended central-bank rate source responded with a usable rate. " +
        "This is an availability problem here, not a statement that the pair has no rate.",
      error: "provider_unavailable",
    };
  }

  const inverse = 1 / rate;
  const provenance = table.kind === "ecb_reference"
    ? `This is the European Central Bank euro foreign exchange reference rate published for ${table.date}, not a live trading quote.${computedNote(from)}`
    : "This is Frankfurter's blended daily rate from central banks and official sources, whose newest " +
      `contributing rate is dated ${table.date}; it is not a European Central Bank reference rate and not a live trading quote.`;

  if (amount === null) {
    return {
      from, to, amount: null, rate, converted: null, kind: table.kind, as_of: table.date,
      verdict: "rate", confidence: 0.95,
      reason:
        `1 ${from} = ${formatRate(rate)} ${to}, equivalently 1 ${to} = ${formatRate(inverse)} ${from}. ` +
        provenance,
    };
  }

  const converted = amount * rate;
  return {
    from, to, amount, rate, converted, kind: table.kind, as_of: table.date,
    verdict: "converted", confidence: 0.95,
    reason:
      `${money(amount)} ${from} is ${money(converted)} ${to} at a rate of 1 ${from} = ` +
      `${formatRate(rate)} ${to}, equivalently 1 ${to} = ${formatRate(inverse)} ${from}. ${provenance}`,
  };
}
