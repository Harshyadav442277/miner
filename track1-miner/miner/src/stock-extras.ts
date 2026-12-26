/**
 * Stock questions one quote does not answer: which of two shares is higher, how far one has moved over a period, and a
 * market capitalisation. Production, 2026-12-25: all three got a single last price.
 */
import { asksYesNo } from "./filed-ratios";
import { knownCompanies, marketCapValue, dilutedCapValue } from "./fundamentals";
import type { StockPriceResult } from "./stockprice";

export type Quote = (ticker: string) => Promise<StockPriceResult>;

/** Two named companies compared by share price. */
export function comparedTickers(question: string): [string, string] | null {
  // Which rose more, or has the larger revenue or yield, is not answered by which share price is higher.
  if (movementAsked(question) || /\b(?:revenues?|sales|earnings|profits?|income|dividends?|yields?|volume|p\/?e|margins?|debt|grew|grow\w*)\b/i.test(question)) return null;
  const [a, b] = knownCompanies(question);
  return a && b && /\b(?:or|vs\.?|versus|than|compared?|between|higher|more|cheaper|lower|expensive|larger|bigger|worth|valuable)\b/i.test(question) ? [a, b] : null;
}

export async function compareQuotes(question: string, [a, b]: [string, string], quote: Quote): Promise<StockPriceResult | null> {
  const [x, y] = await Promise.all([quote(a), quote(b)]);
  if (typeof x.price !== "number" || typeof y.price !== "number" || x.currency !== y.currency) return null;
  if (/\bmarket\s*cap(?:itali[sz]ation)?\b|\bworth\s+more\b|\bmore\s+valuable\b|\bvaluation\b/i.test(question)) {
    const caps = await Promise.all([x, y].map((r) => marketCapValue(r.ticker!, r.price!, r.currency ?? "").catch(() => null).then((c) => c ?? dilutedCapValue(r.ticker!, r.price!, r.currency ?? "").catch(() => null))));
    const [m, n] = caps;
    if (!m || !n) return null;
    const low = /\b(?:lower|smaller|less)\b/i.test(question);
    const [big, small] = m.usd >= n.usd ? [x, y] : [y, x];
    const usd = (v: number): string => (v >= 1e12 ? `$${(v / 1e12).toFixed(2)} trillion` : `$${(v / 1e9).toFixed(2)} billion`);
    const cap = (r: StockPriceResult): string => usd(r === x ? m.usd : n.usd);
    return { ...x, confidence: 0.85, reason: `${asksYesNo(question) ? ((low ? small : big) === x ? "Yes: " : "No: ") : ""}${big.name ?? big.ticker} has the larger market capitalisation, about ${cap(big)}, against ${cap(small)} for ${small.name ?? small.ticker}: ` +
      "shares outstanding from each company's latest SEC filing times its last quoted price." };
  }
  const label = (r: StockPriceResult): string => `${r.name ?? r.ticker} (${r.ticker}) at ${r.price!.toFixed(2)} ${r.currency}`;
  const [hi, lo] = x.price >= y.price ? [x, y] : [y, x];
  const low = /\b(?:lower|cheaper|less)\b/i.test(question);
  const yesNo = asksYesNo(question) ? ((low ? lo : hi) === x ? "Yes: " : "No: ") : "";
  const first = low ? `${label(lo)} is priced lower than ${label(hi)}` : `${label(hi)} is priced higher than ${label(lo)}`;
  return { ...x, confidence: 0.85, reason: `${yesNo}${first}, on their last quotes; a share price alone does not say which company is worth more.` };
}

const PERIODS: Array<[RegExp, string, string]> = [
  [/\bthis year\b|\byear[- ]to[- ]date\b|\bytd\b|\bsince (?:january|the start of the year)\b/i, "ytd", "so far this year"],
  [/\b(?:past|last) (?:12 months|year)\b|\bover (?:a|the) year\b/i, "1y", "over the past year"],
  [/\b(?:past|last|this) month\b/i, "1mo", "over the past month"],
  [/\b(?:past|last|this) week\b/i, "5d", "over the past week"],
];

/** The range a movement question asks about, or null. */
export function movementAsked(question: string): { range: string; words: string } | null {
  if (!/\b(?:ris(?:e|en|ing)|rose|fall(?:en|ing)?|fell|gain\w*|los[et]\w*|up|down|chang\w*|perform\w*|return\w*|mov(?:e|ed|ement)|drop\w*|climb\w*)\b/i.test(question) || /\bwill\b/i.test(question)) return null;
  const hit = PERIODS.find(([re]) => re.test(question));
  return hit ? { range: hit[1], words: hit[2] } : null;
}

export function movementText(r: StockPriceResult, from: number, words: string): StockPriceResult {
  const pct = ((r.price! - from) / from) * 100;
  return { ...r, reason: `${r.name ?? r.ticker} (${r.ticker}) is ${pct >= 0 ? "up" : "down"} ${Math.abs(pct).toFixed(2)}% ${words}, ` +
    `from ${from.toFixed(2)} to ${r.price!.toFixed(2)} ${r.currency} at the last quote.` };
}

export async function withCap(question: string, r: StockPriceResult): Promise<StockPriceResult> {
  if (!/\bmarket\s*cap(?:itali[sz]ation)?\b/i.test(question) || !r.ticker || typeof r.price !== "number") return r;
  const cap = await marketCapValue(r.ticker, r.price, r.currency ?? "").catch(() => null)
    ?? await dilutedCapValue(r.ticker, r.price, r.currency ?? "").catch(() => null);
  const lead = cap ? cap.text.replace(/^Its /, `${r.name ?? r.ticker}'s `)
    : `The market capitalisation of ${r.name ?? r.ticker} was not retrieved.`;
  return { ...r, reason: `${lead} ${r.reason}` };
}
