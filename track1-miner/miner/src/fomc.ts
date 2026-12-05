/**
 * What the Federal Open Market Committee decided at a meeting, read from the federal funds target range itself.
 *
 * Prediction markets about a meeting are proxies: "No change in Fed interest rates after the January 2026 meeting?"
 * settled Yes, and a question "did the Fed change rates?" was answered Yes from it, which is the opposite of the
 * decision (G423, 2026-12-05 audit). The decision is a fact in the target range, which the Federal Reserve Bank of
 * New York publishes with every EFFR observation (markets.newyorkfed.org/api/rates/unsecured/effr), and the
 * meeting dates are the Federal Reserve Board's own calendar (federalreserve.gov/monetarypolicy/fomccalendars.htm,
 * read 2026-12-05). A range moves the day after the decision, so the range on the decision day is "before" and the
 * range a few days later is "after".
 */
import type { EventOutcomeResult } from "./eventoutcome";

const TIMEOUT_MS = Number(process.env.EVENT_TIMEOUT_MS ?? 5_000);
const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
const SOURCE = "https://markets.newyorkfed.org/api/rates/unsecured/effr/search.json";
const CALENDAR = "federalreserve.gov/monetarypolicy/fomccalendars.htm";

/** Decision day (second day) of each scheduled meeting, by the month it falls in. Source: the Board's calendar, 2026-12-05. */
const DECISION: Record<string, string> = {
  "2024-01": "2024-01-31", "2024-03": "2024-03-20", "2024-04": "2024-05-01" /* 30 April to 1 May */, "2024-05": "2024-05-01", "2024-06": "2024-06-12", "2024-07": "2024-07-31",
  "2024-09": "2024-09-18", "2024-11": "2024-11-07", "2024-12": "2024-12-18",
  "2025-01": "2025-01-29", "2025-03": "2025-03-19", "2025-05": "2025-05-07", "2025-06": "2025-06-18", "2025-07": "2025-07-30",
  "2025-09": "2025-09-17", "2025-10": "2025-10-29", "2025-12": "2025-12-10",
  "2026-01": "2026-01-28", "2026-03": "2026-03-18", "2026-04": "2026-04-29", "2026-06": "2026-06-17", "2026-07": "2026-07-29",
  "2026-09": "2026-09-16", "2026-10": "2026-10-28", "2026-12": "2026-12-09",
};

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = new RegExp(String.raw`\b(${MONTHS.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?\s+(?:of\s+)?(20\d{2})\b`, "i");

export interface FomcAsk {
  month: string;
  /** What is asked: a move, no move, any change, or the resulting range. */
  kind: "cut" | "raise" | "hold" | "change" | "range";
  /** A size in basis points, and whether it is "at least". */
  bps?: number;
  atLeast?: boolean;
}

/** "Did the Fed cut rates by 25 bps at its December 2025 meeting?" as a month and what is asked about it. Pure. */
export function fomcAsk(text: string): FomcAsk | null {
  const s = String(text ?? "");
  if (!/\b(?:fed|fomc|federal\s+reserve|federal\s+open\s+market)\b/i.test(s) || /\b(?:ecb|boe|boj|bank\s+of\s+(?:england|japan|canada)|european\s+central)\b/i.test(s)) return null;
  const m = s.match(MONTH_RE);
  if (!m) return null;
  // "By December 2025" is every meeting up to then, not the December one.
  if (new RegExp(String.raw`\bby\s+(?:the\s+)?(?:end\s+of\s+)?(?:${MONTHS.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b`, "i").test(s)) return null;
  const mi = MONTHS.findIndex((x) => x.startsWith(m[1]!.toLowerCase().slice(0, 3)));
  const month = `${m[2]}-${String(mi + 1).padStart(2, "0")}`;
  const hold = /\b(?:no\s+change|unchanged|hold|holds|held|holding|steady|pause[sd]?|keep|keeps|kept|maintain(?:s|ed)?|leave|leaves|left)\b/i.test(s);
  const cut = /\b(?:cut|cuts|cutting|lower|lowers|lowered|reduce[sd]?|decrease[sd]?|ease[sd]?|easing)\b/i.test(s);
  const raise = /\b(?:hike[sd]?|hiking|raise[sd]?|raising|increase[sd]?|tighten(?:s|ed)?)\b/i.test(s);
  const change = /\bchange[sd]?\b/i.test(s);
  // The question must be about rates: "Did Powell hold a press conference in December 2025?" is not a hold of the rate.
  if (!/\b(?:rates?|interest|federal\s+funds|funds\s+rate|target\s+range|basis\s+points?|bps|monetary\s+policy|policy\s+rate)\b/i.test(s)) return null;
  const range = /\b(?:target\s+range|federal\s+funds\s+(?:target\s+)?(?:rate|range)|funds\s+rate|policy\s+rate)\b/i.test(s) && /\bwhat\b|\brange\b/i.test(s) && !cut && !raise && !hold;
  const kinds = [cut && "cut", raise && "raise", hold && "hold"].filter(Boolean) as Array<"cut" | "raise" | "hold">;
  const kind = range ? "range" : kinds.length === 1 ? kinds[0]! : kinds.length === 0 && change ? "change" : null;
  if (!kind) return null;
  const b = s.match(/\b(\d{1,3})\s*(?:\+\s*)?(?:bps?|basis\s+points?)\b/i);
  const quarter = /\bquarter[-\s]point\b/i.test(s) ? 25 : /\bhalf[-\s]point\b/i.test(s) ? 50 : undefined;
  const bps = b ? Number(b[1]) : quarter;
  return { month, kind, ...(bps ? { bps } : {}), ...(bps && (/\b(?:at\s+least|or\s+more)\b|\d\s*\+/i.test(s)) ? { atLeast: true } : {}) };
}

interface Rate { date: string; from: number; to: number }

async function targetRange(start: string, end: string): Promise<Rate[] | null> {
  try {
    const r = await fetch(`${SOURCE}?startDate=${start}&endDate=${end}`, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return null;
    const j = (await r.json()) as { refRates?: Array<{ effectiveDate?: string; targetRateFrom?: number; targetRateTo?: number }> };
    const rows = (j.refRates ?? []).filter((x) => x.effectiveDate && Number.isFinite(x.targetRateFrom) && Number.isFinite(x.targetRateTo))
      .map((x) => ({ date: x.effectiveDate!, from: x.targetRateFrom!, to: x.targetRateTo! }));
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    return null;
  }
}

const day = (d: string, n: number): string => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const pct = (n: number): string => `${n.toFixed(2)}%`;
const monthName = (m: string): string => `${MONTHS[Number(m.slice(5)) - 1]![0]!.toUpperCase()}${MONTHS[Number(m.slice(5)) - 1]!.slice(1)} ${m.slice(0, 4)}`;

/** The yes or no a decision gives to the move asked about, or "range" for a question about the resulting range. Pure. */
export function judge(ask: FomcAsk, deltaBps: number): boolean | "range" {
  const size = Math.abs(deltaBps);
  const sized = (move: boolean): boolean => move && (ask.bps === undefined || (ask.atLeast ? size >= ask.bps : size === ask.bps));
  if (ask.kind === "cut") return sized(deltaBps < 0);
  if (ask.kind === "raise") return sized(deltaBps > 0);
  if (ask.kind === "hold") return deltaBps === 0;
  if (ask.kind === "change") return deltaBps !== 0;
  return "range";
}

/** The FOMC decision a question asks about, from the target range; null when it is not one or the data cannot say. */
export async function resolveFomc(question: string, now = new Date()): Promise<EventOutcomeResult | null> {
  const ask = fomcAsk(question);
  if (!ask) return null;
  const decided = DECISION[ask.month];
  if (!decided) {
    // The calendar was read for 2024 to 2026: a month without a meeting in that span had no decision.
    if (ask.month < "2024-01" || ask.month > "2026-12") return null;
    // "Did it hold rates?" is not answered No for a month with no meeting: there was no decision to hold.
    const moveAsked = ask.kind === "cut" || ask.kind === "raise" || ask.kind === "change";
    return { verdict: "resolved", confidence: 0.85, outcome: moveAsked ? "No" : "No meeting", market: null, event: null, venue: "Federal Reserve", play_money: false, source: CALENDAR,
      reason: `${moveAsked ? "No: t" : "T"}he Federal Open Market Committee had no scheduled meeting in ${monthName(ask.month)}, so it made no rate decision that month${moveAsked ? "" : ", neither a hold nor a change"} (the Board's meeting calendar, ${CALENDAR}).` };
  }
  if (Date.parse(`${decided}T00:00:00Z`) >= Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) return null;
  const rows = await targetRange(day(decided, -3), day(decided, 6));
  const before = rows?.filter((r) => r.date <= decided).at(-1);
  const after = rows?.filter((r) => r.date > decided).at(-1);
  if (!before || !after) return null;
  const delta = Math.round((after.to - before.to) * 100);
  const move = delta === 0 ? `held the target range at ${pct(before.from)} to ${pct(before.to)}`
    : `${delta < 0 ? "lowered" : "raised"} the target range by ${Math.abs(delta)} basis points, from ${pct(before.from)}–${pct(before.to)} to ${pct(after.from)}–${pct(after.to)}`;
  const what = `the Federal Open Market Committee ${move} at its ${monthName(ask.month)} meeting (decision ${decided})`;
  const basis = `This is the federal funds target range the Federal Reserve Bank of New York publishes with each EFFR observation (${SOURCE}), read on the decision day and after it.`;
  const verdict = judge(ask, delta);
  if (verdict === "range") {
    const range = `${pct(after.from)} to ${pct(after.to)}`;
    return { verdict: "resolved", confidence: 0.9, outcome: range, market: null, event: null, venue: "NY Fed", play_money: false, source: SOURCE,
      reason: `The federal funds target range after the ${monthName(ask.month)} meeting was ${range}: ${what}. ${basis}` };
  }
  const word = verdict ? "Yes" : "No";
  return { verdict: "resolved", confidence: 0.9, outcome: word, market: null, event: null, venue: "NY Fed", play_money: false, source: SOURCE,
    reason: `${word}: ${what}. ${basis}` };
}
