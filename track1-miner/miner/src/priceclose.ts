/**
 * "Did Bitcoin close above $100,000 on December 31, 2025?" is a proposition about one day's closing price, and a
 * prediction market for "reach $100,000 by December 31" is another: it settles Yes the moment the price touches the
 * level, any time in the year. Matched by word coverage the two read as one, and the 2025 question was answered Yes
 * when Bitcoin closed the year near $87,500 (G423, 2026-12-05 audit). So the kinds are told apart, and a close
 * question is settled from the daily close itself, read from Bitstamp (cryptoprice.ts), the one price source here
 * whose terms allow resale.
 */
import { knownAsset, lookupCryptoPrice, requestedDate } from "./cryptoprice";
import type { EventOutcomeResult } from "./eventoutcome";

const CLOSE = /\b(?:clos(?:e|es|ed|ing)|settl(?:e|es|ed|ing)|finish(?:es|ed)?|end(?:s|ed)?\s+(?:the\s+)?(?:day|year|month|week))\b/i;
const TOUCH = /\b(?:reach(?:es|ed)?|hit(?:s|ting)?|touch(?:es|ed)?|dip(?:s|ped)?\s+to|(?:rise|rises|rose|climb\w*|surge\w*|fall\w*|fell|drop\w*)\s+to)\b/i;
const HAS_PRICE = /\$\s*\d|\b\d[\d,.]*\s*(?:k|usd|dollars)\b/i;

/**
 * How a price proposition is judged: by the close of a day, or by touching the level at any time. Null when the text
 * is no price proposition or does not say. Pure.
 */
export function priceKind(text: string): "close" | "touch" | null {
  const s = String(text ?? "");
  if (!HAS_PRICE.test(s)) return null;
  const c = CLOSE.test(s), t = TOUCH.test(s);
  return c === t ? null : c ? "close" : "touch";
}

/** True when both texts are price propositions of different kinds: a close is not a touch. Pure. */
export function priceKindConflict(question: string, marketText: string): boolean {
  const q = priceKind(question), m = priceKind(marketText);
  return q !== null && m !== null && q !== m;
}

export interface CloseAsk { direction: "above" | "below"; level: number; date: string; or_equal: boolean }

const LEVEL = /\b(?:(at\s+or\s+)?(above|over|higher\s+than|greater\s+than)|(at\s+or\s+)?(below|under|lower\s+than|less\s+than))\s+\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|m|million)?\b/i;

/** "close above $100,000 on 2025-12-31", "closing below 90k at the end of 2025": a level, a side and a day. Pure. */
export function closeAsk(text: string, now = new Date()): CloseAsk | null {
  const s = String(text ?? "");
  if (priceKind(s) !== "close") return null;
  const m = s.match(LEVEL);
  if (!m) return null;
  const base = Number((m[5] ?? "").replace(/,/g, ""));
  if (!Number.isFinite(base) || base <= 0) return null;
  const mult = /^k|^t/i.test(m[6] ?? "") ? 1e3 : /^m/i.test(m[6] ?? "") ? 1e6 : 1;
  const year = s.match(/\b(?:end\s+of|last\s+day\s+of|year[-\s]end(?:\s+of)?)\s+(20\d{2})\b/i)?.[1];
  const date = requestedDate(s, now) ?? (year ? `${year}-12-31` : null);
  if (!date || Date.parse(`${date}T00:00:00Z`) >= Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) return null;
  return { direction: m[2] ? "above" : "below", level: base * mult, date, or_equal: Boolean(m[1] ?? m[3]) };
}

const usd = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 4 : 2 })}`;

/** The answer to a close question about a listed cryptocurrency, or null when it is not one or its close could not be read. */
export async function resolveClose(question: string, now = new Date()): Promise<EventOutcomeResult | null> {
  const ask = closeAsk(question, now);
  // The asset is what closes: it must be named before the close verb. "Did MicroStrategy close above $300 on 2025-12-31 as
  // Bitcoin rallied?" is about MicroStrategy's shares, not Bitcoin's close.
  const at = question.search(CLOSE);
  const asset = ask ? knownAsset(at > 0 ? question.slice(0, at) : question) : null;
  if (!ask || !asset) return null;
  const r = await lookupCryptoPrice(`${asset.name} price on ${ask.date}`, asset.symbol, now);
  if (r.verdict !== "historical_price" || typeof r.close !== "number") return null;
  const yes = ask.direction === "above" ? (ask.or_equal ? r.close >= ask.level : r.close > ask.level) : (ask.or_equal ? r.close <= ask.level : r.close < ask.level);
  const word = yes ? "Yes" : "No";
  return {
    verdict: "resolved", confidence: 0.85, outcome: word, market: null, event: null, venue: "Bitstamp", play_money: false, source: "Bitstamp",
    reason: `${word}: ${asset.name} closed at ${usd(r.close)} on ${ask.date}, ${r.close === ask.level ? "exactly" : r.close > ask.level ? "above" : "below"} the ${usd(ask.level)} level asked about. ` +
      `The close is Bitstamp's ${asset.symbol}/USD daily candle for that UTC day; a market that fixes its close at another hour, or on another exchange, can differ.`,
  };
}
