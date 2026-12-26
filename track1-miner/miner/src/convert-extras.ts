/**
 * Conversion questions with more than one number to give. Production, 2026-12-25: "Is 100 dollars more than 100
 * euros?" got a conversion with no yes or no, and "pounds to rupees and dollars" got rupees only.
 */
import { amountText, normalizeCurrency, type CurrencyResult } from "./currency";

/** Coin names as their codes and "half a" as a number, so "half a bitcoin in dollars" is read. Pure. */
export function plainAmounts(question: string): string {
  return String(question ?? "")
    .replace(/\bhalf\s+(?:a|an|of\s+a)\s+(?=bitcoin|ether|solana|BTC\b|ETH\b|dollar|euro|pound)/gi, "0.5 ")
    .replace(/\bbitcoins?\b/gi, "BTC").replace(/\b(?:ethereum|ether)\b/gi, "ETH").replace(/\bsolana\b/gi, "SOL");
}

/** Two or more currencies after "to" or "in": "to rupees and dollars", "into EUR, GBP and JPY". Pure. */
export function severalTargets(question: string): string[] {
  const m = String(question ?? "").match(/\b(?:to|into|in)\s+((?:[A-Za-z ]{3,20}?\s*(?:,\s*and\s+|,\s*|\s+and\s+))+[A-Za-z ]{3,20}?)\s*(?:[?.!]|$)/);
  if (!m) return [];
  const codes = m[1]!.split(/\s*,\s*and\s+|\s*,\s*|\s+and\s+/).map((x) => normalizeCurrency(x.trim()));
  return codes.every(Boolean) ? [...new Set(codes as string[])].slice(0, 4) : [];
}

/** "Is 100 dollars more than 100 euros?": the two sides, or null. Pure. */
export function moneyComparison(question: string): { a: number; from: string; b: number; to: string; less: boolean } | null {
  const m = String(question ?? "").match(/^\s*(?:is|are)\s+([\d,.]+)\s+([A-Za-z ]+?)\s+(?:worth\s+)?(more|less|bigger|greater|smaller)\s+than\s+([\d,.]+)\s+([A-Za-z ]+?)\s*\??\s*$/i);
  if (!m) return null;
  const [from, to] = [normalizeCurrency(m[2]!), normalizeCurrency(m[5]!)];
  const [a, b] = [Number(m[1]!.replace(/,/g, "")), Number(m[4]!.replace(/,/g, ""))];
  return from && to && from !== to && Number.isFinite(a) && Number.isFinite(b) ? { a, from, b, to, less: /less|smaller/i.test(m[3]!) } : null;
}

type Convert = (from: string, to: string, amount: number | null) => Promise<CurrencyResult>;

export async function convertExtras(question: string, from: string | null, amount: number | null, convert: Convert): Promise<CurrencyResult | null> {
  const cmp = moneyComparison(question);
  if (cmp) {
    const r = await convert(cmp.from, cmp.to, cmp.a);
    if (r.converted === null) return r;
    const yes = cmp.less ? r.converted < cmp.b : r.converted > cmp.b;
    return { ...r, reason: `${yes ? "Yes" : "No"}: ${amountText(cmp.a)} ${cmp.from} is ${amountText(r.converted)} ${cmp.to}, ` +
      `${r.converted > cmp.b ? "more than" : r.converted < cmp.b ? "less than" : "equal to"} ${amountText(cmp.b)} ${cmp.to}. ${r.reason}` };
  }
  const targets = from ? severalTargets(question).filter((t) => t !== from) : [];
  if (targets.length < 2) return null;
  const all = await Promise.all(targets.map((t) => convert(from!, t, amount)));
  if (all.some((r) => r.rate === null)) return null;
  const parts = all.map((r) => r.converted === null ? `${amountText(r.rate!)} ${r.to}` : `${amountText(r.converted)} ${r.to}`);
  const lead = `${amount === null ? `1 ${from}` : `${amountText(amount)} ${from}`} is ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}.`;
  return { ...all[0]!, reason: `${lead} ${all.map((r) => r.reason.match(/This is .*$/)?.[0] ?? "")[0]}`.trim() };
}
