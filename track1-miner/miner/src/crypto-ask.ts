/**
 * What a price question asks beyond "which coin, in what currency": a coin by its name, another time, an amount.
 * Found on production 2026-12-08: "price of bitcoin in 2020", "last week" and "all-time high" were all answered with
 * today's price at 0.9, "2.5 BTC" with one bitcoin's, and "Tron" and "Stellar" were refused.
 * Read only by cryptoprice.ts: knownAsset also feeds financial and conversion questions, where these are ordinary words.
 */

import { editDistance } from "./sanctions-names";

/**
 * Coin names and the ticker Bitstamp or Coinbase files them under, each read from those venues' own currency lists on
 * 2026-12-08. A name that is also an English word counts only as a capitalised proper name.
 */
const NAMES: Array<[RegExp, string]> = [
  [/\bshiba[\s-]*inu\b/i, "SHIB"], [/\btoncoin\b/i, "TON"], [/\btron\b/i, "TRX"], [/\bStellar\b/, "XLM"],
  [/\bpolygon\b/i, "POL"], [/\buniswap\b/i, "UNI"], [/\bdogwifhat\b/i, "WIF"], [/\bhedera\b/i, "HBAR"], [/\bAptos\b/, "APT"],
  [/\bNEAR\b/, "NEAR"], [/\bnear protocol\b/i, "NEAR"], [/\barbitrum\b/i, "ARB"], [/\bOptimism\b/, "OP"], [/\bCosmos\b/, "ATOM"],
  [/\bfilecoin\b/i, "FIL"], [/\binternet computer\b/i, "ICP"], [/\bAave\b/i, "AAVE"], [/\bhyperliquid\b/i, "HYPE"],
  [/\bwrapped\s+bnb\b/i, "WBNB"], [/\bmonero\b/i, "XMR"], [/\bpancake\s?swap\b/i, "CAKE"], [/\bzcash\b/i, "ZEC"], [/\bcelestia\b/i, "TIA"], [/\bInjective\b/, "INJ"], [/\balgorand\b/i, "ALGO"], [/\bvechain\b/i, "VET"],
];

/** The coin a name stands for, or null. "ETH on Polygon" names a chain, and "near" in "near the top" is no coin. */
export function namedCoin(text: string): { name: string; symbol: string } | null {
  const s = String(text ?? "");
  if (/\b(?:satoshis?|sats)\b/i.test(s) && !/satoshi\s+(?:vision|nakamoto)/i.test(s)) return { name: "Bitcoin", symbol: "BTC" };
  for (const [re, symbol] of NAMES) {
    const m = s.match(re);
    if (!m || /\bon\s+(?:the\s+)?$/i.test(s.slice(0, m.index))) continue;
    return { name: m[0].replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), symbol };
  }
  return null;
}

/** Wrapped forms of a chain's own coin: the contract takes the coin and returns it one for one. */
export const WRAPS: Record<string, string> = { WBNB: "BNB", WAVAX: "AVAX", WPOL: "POL", WMATIC: "POL" };

const LONG_NAMES: Array<[string, string]> = [["bitcoin", "BTC"], ["ethereum", "ETH"], ["dogecoin", "DOGE"], ["cardano", "ADA"],
  ["litecoin", "LTC"], ["polkadot", "DOT"], ["chainlink", "LINK"], ["avalanche", "AVAX"], ["solana", "SOL"]];

/**
 * The major coin a long word with one slip may mean ("etherium", "bitcion", "dogcoin"), or null. A suggestion only:
 * many coins are one letter from a major, so no price is read for it. From seven letters: "Aether" is not "Tether".
 */
export function misspeltCoin(word: string): { name: string; symbol: string } | null {
  const w = word.toLowerCase();
  if (w.length < 7) return null;
  const hit = LONG_NAMES.find(([n]) => n !== w && editDistance(w, n) === 1);
  return hit ? { name: hit[0][0]!.toUpperCase() + hit[0].slice(1), symbol: hit[1] } : null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = MONTHS.join("|");
const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** "3 days ago", "a year ago", "on March 5" (the latest one already past), as YYYY-MM-DD; null otherwise. */
export function relativeDate(text: string, now: Date): string | null {
  const s = String(text ?? "");
  const ago = s.match(/\b(\d{1,3}|an?|one)\s+(day|week|month|year)s?\s+ago\b/i);
  if (ago) {
    const n = /^\d/.test(ago[1]!) ? Number(ago[1]) : 1;
    const d = new Date(now);
    const unit = ago[2]!.toLowerCase();
    if (unit === "day") d.setUTCDate(d.getUTCDate() - n);
    else if (unit === "week") d.setUTCDate(d.getUTCDate() - 7 * n);
    else if (unit === "month") d.setUTCMonth(d.getUTCMonth() - n);
    else d.setUTCFullYear(d.getUTCFullYear() - n);
    return day(d.getTime());
  }
  const md = s.match(new RegExp(String.raw`\bon\s+(?:the\s+)?(?:(${MONTH})\s+(\d{1,2})|(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(${MONTH}))(?:st|nd|rd|th)?\b(?!,?\s*\d{4})`, "i"));
  if (!md) return null;
  const month = MONTHS.indexOf((md[1] ?? md[4])!.toLowerCase());
  const dom = Number(md[2] ?? md[3]);
  let ms = Date.UTC(now.getUTCFullYear(), month, dom);
  if (ms > now.getTime()) ms = Date.UTC(now.getUTCFullYear() - 1, month, dom);
  return day(ms);
}

export interface OtherTime { error: "prediction" | "record_not_read" | "period_not_priced"; reason: (label: string) => string }

/** A time this route cannot price: a forecast, a record high or low, or a span longer than one day. Null means now. */
export function otherTime(text: string): OtherTime | null {
  const s = String(text ?? "");
  if (/\bwill\s+(?:the\s+)?(?:price|(?!you\b|i\b|we\b)[\w$']+\s+(?:price\s+)?(?:be|reach|hit|go|rise|fall|drop|cost|trade))\b|\b(?:predict\w*|forecast\w*|price\s+target)\b|\b(?:next\s+(?:week|month|year)|tomorrow)\b|\bby\s+(?:the\s+end\s+of\s+)?20\d\d\b/i.test(s)) {
    return { error: "prediction", reason: (label) => `No price is given: this asks what ${label} will be worth, which would be a prediction, and none is made. Ask for the current price, or for a past day as YYYY-MM-DD.` };
  }
  if (/\ball[- ]time\s+(?:high|low)\b|\b(?:highest|lowest)\s+(?:price\s+)?ever\b/i.test(s) || /\bATH\b/.test(s)) {
    return { error: "record_not_read", reason: (label) => `No price is given: this asks for ${label}'s record high or low, which this price source does not state, and today's price is not it. Ask for the current price, or for a past day as YYYY-MM-DD.` };
  }
  // "BTC price now, after it fell last week" asks about now.
  if (/\b(?:current(?:ly)?|now|today|live|latest)\b/i.test(s)) return null;
  const span = s.match(new RegExp(String.raw`\b(?:last\s+(?:week|month|year|quarter)|(?:in|during|back\s+in|end\s+of)\s+(?:(?:${MONTH})\s+)?20\d\d)\b`, "i"))?.[0];
  if (!span) return null;
  return { error: "period_not_priced", reason: (label) => `No price is given: "${span.trim()}" is a span of time, and ${label} is quoted here for now or for one UTC day, not for a period. Name a day as YYYY-MM-DD.` };
}

const WORD_NUMBERS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, ten: 10, hundred: 100, thousand: 1_000 };

/** How much of the coin is being valued ("2.5 BTC", "1000 satoshis"), or null for one unit. */
export function askedAmount(text: string, asset: { name: string; symbol: string }): number | null {
  const s = String(text ?? "");
  const NUM = String.raw`(?<![\w$.,-])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+|two|three|four|five|ten|hundred|thousand|one|a)`;
  const read = (v: string): number => (/^[\d.]/.test(v) ? Number(v.replace(/,/g, "")) : WORD_NUMBERS[v.toLowerCase()] ?? 1);
  const sats = asset.symbol === "BTC" ? s.match(new RegExp(String.raw`${NUM}\s+(?:satoshis?|sats)\b`, "i"))?.[1] : undefined;
  if (sats) return Number((read(sats) * 1e-8).toFixed(8));
  const unit = [asset.symbol, asset.name].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const m = s.match(new RegExp(String.raw`${NUM}\s+(?:${unit})s?\b`, "i"));
  if (!m) return null;
  // "the 2026 BTC price", "in 2020 bitcoin": a year, not a holding.
  if (/^20\d\d$/.test(m[1]!) && /\b(?:the|in|during|since|of|end of)\s+$/i.test(s.slice(0, m.index))) return null;
  const n = read(m[1]!);
  return n > 0 && n !== 1 ? n : null;
}

/** "What is it trading at, and where will it be next week?": the present is asked as well as the forecast. */
export const asksNowToo = (text: string): boolean =>
  /\b(?:trading\s+at|current\s+price|price\s+(?:right\s+)?now|right\s+now|worth\s+now)\b/i.test(String(text ?? ""));

/** The dollars to be spent in "how much ETH can I buy with $500?", or null. */
export function sumToSpend(text: string): number | null {
  const s = String(text ?? "");
  if (!/\b(?:buy|buys|get|purchase)\b/i.test(s)) return null;
  const m = s.match(/\$\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(k\b)?/i);
  const n = m ? Number(`${m[1]!.replace(/,/g, "")}${m[2] ?? ""}`) * (m[3] ? 1_000 : 1) : NaN;
  return n > 0 ? n : null;
}

/** Whether the question is about the move over the day rather than the level. */
export const asksMove = (text: string): boolean =>
  /\b(?:up\s+or\s+down|(?:gone|went)\s+(?:up|down)|(?:24[\s-]*(?:h|hr|hour)s?)\b.{0,20}\bchange|change[ds]?\b.{0,20}\b(?:today|24)|(?:gain|loss|move)d?\s+today|(?:up|down)\s+today)/i.test(String(text ?? ""));

export const asksPeg = (text: string): boolean => /\b(?:de-?)?peg(?:ged|ging)?\b/i.test(String(text ?? ""));
