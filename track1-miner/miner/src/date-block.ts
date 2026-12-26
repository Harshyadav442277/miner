/**
 * A question that names a DAY is answered at a block: the first one at or after 00:00 UTC of that day, found from the
 * blocks' own timestamps. "Total supply of USDC on 1 January 2025" was answered with today's (held-out, 2026-12-25).
 * Checked against DefiLlama's block index for Ethereum, Base and Arbitrum on the same day.
 */
import { pastRpcs } from "./archive-rpcs";

const BUDGET_MS = 4_000;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const DAY = "(\\d{1,2})(?:st|nd|rd|th)?";

export interface AskedDay { day: string; ts: number; text: string }

/** The past day a question names, `{ vague }` for a past period that is no single day, or null. Pure. */
export function askedDay(question: string, now = new Date()): AskedDay | { vague: string } | null {
  const q = String(question ?? "");
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 1000;
  const iso = q.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  const dmy = q.match(new RegExp(`\\b${DAY}\\s+(?:of\\s+)?${MONTH},?\\s+(20\\d\\d)\\b`, "i"));
  const mdy = q.match(new RegExp(`\\b${MONTH}\\s+${DAY},?\\s+(20\\d\\d)\\b`, "i"));
  const yesterday = q.match(/\byesterday\b/i);
  const dates = q.match(new RegExp(`\\b20\\d\\d-\\d\\d-\\d\\d\\b|\\b${DAY}\\s+(?:of\\s+)?${MONTH},?\\s+20\\d\\d\\b|\\b${MONTH}\\s+${DAY},?\\s+20\\d\\d\\b|\\byesterday\\b`, "gi")) ?? [];
  // Two days, or "since" one, ask about a change: one block would not answer it.
  if (dates.length > 1 || (dates.length && /\b(?:since|between)\b/i.test(q))) return { vague: dates.join(" to ") };
  const month = (name: string): number => MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  const at = iso ? [+iso[1]!, +iso[2]! - 1, +iso[3]!, iso[0]] : dmy ? [+dmy[3]!, month(dmy[2]!), +dmy[1]!, dmy[0]] : mdy ? [+mdy[3]!, month(mdy[1]!), +mdy[2]!, mdy[0]] : null;
  if (at || yesterday) {
    const ts = at ? Date.UTC(at[0] as number, at[1] as number, at[2] as number) / 1000 : today - 86_400;
    if (ts === today) return null;
    // 31 February would roll over to 3 March and be read as that day.
    if (at && new Date(ts * 1000).getUTCDate() !== at[2]) return { vague: String(at[3]) };
    return { day: new Date(ts * 1000).toISOString().slice(0, 10), ts, text: String(at ? at[3] : yesterday![0]) };
  }
  const vague = q.match(new RegExp(`\\b(?:(?:in|during|as of|at the end of|end of)\\s+(?:${MONTH}\\s+)?20\\d\\d|last\\s+(?:week|month|year)|a\\s+(?:week|month|year)\\s+ago)\\b`, "i"))?.[0];
  // The current year or month is not a past period.
  if (!vague) return null;
  const inMonth = vague.match(new RegExp(`${MONTH}\\s+20`, "i"))?.[1];
  if (vague.includes(String(now.getUTCFullYear())) && (!inMonth || month(inMonth) === now.getUTCMonth())) return null;
  return { vague };
}

interface Block { n: number; t: number }

/** The first block at or after `ts`; "future" or "before_genesis" when there is none; null when unread in time. */
export async function blockAtTime(urls: readonly string[], ts: number, budgetMs = BUDGET_MS): Promise<Block | "future" | "before_genesis" | null> {
  const deadline = Date.now() + budgetMs;
  const read = async (tag: string): Promise<Block | null> => {
    for (const url of urls) {
      if (Date.now() >= deadline) return null;
      try {
        const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(Math.max(1, Math.min(2_000, deadline - Date.now()))),
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: [tag, false] }) });
        const b = ((await r.json()) as { result?: { number?: string; timestamp?: string } | null }).result;
        if (b?.number && b.timestamp) return { n: Number(BigInt(b.number)), t: Number(BigInt(b.timestamp)) };
      } catch { /* the next endpoint */ }
    }
    return null;
  };
  let [lo, hi] = await Promise.all([read("0x1"), read("latest")]);
  if (!lo || !hi) return null;
  if (ts > hi.t) return "future";
  if (ts <= lo.t) return "before_genesis";
  // Interpolation on the timestamps, with every third step a bisection so an uneven block time cannot stall it.
  for (let step = 1; hi.n - lo.n > 1 && step <= 48; step++) {
    const guess = step % 3 === 0 ? Math.floor((lo.n + hi.n) / 2) : lo.n + Math.floor(((ts - lo.t) * (hi.n - lo.n)) / (hi.t - lo.t));
    const n = Math.min(hi.n - 1, Math.max(lo.n + 1, guess));
    const b = await read(`0x${n.toString(16)}`);
    if (!b) return null;
    if (b.t >= ts) hi = b; else lo = b;
  }
  return hi.n - lo.n <= 1 ? hi : null;
}

export type DayBlock = { block: number; note: string; lead: string; text: string } | { fail: string; error: string };

/** The block to read for the day a question names, what to say about it, or why none; null when no past day is named. */
export async function dayBlock(question: string, chain: string, label: string): Promise<DayBlock | null> {
  const asked = askedDay(question);
  if (!asked) return null;
  if ("vague" in asked) return { error: "date_without_block", fail: `"${asked.vague}" is not a single day, so no block was chosen and no figure is given; the current one would be a different figure. Name a day (for example 1 January 2025) or a block number.` };
  const found = await blockAtTime(pastRpcs(chain), asked.ts);
  if (found === "future") return { error: "future_date", fail: `${asked.day} has not happened yet on ${label}, so there is nothing to read for it.` };
  if (found === "before_genesis") return { error: "before_genesis", fail: `${asked.day} is before the first block of ${label}, so there is nothing to read for it.` };
  if (!found) return { error: "date_block_unavailable", fail: `The block for 00:00 UTC on ${asked.day} on ${label} could not be found in time, so no figure is given; the current one would be a different figure. Name the block number, or retry.` };
  const stamp = new Date(found.t * 1000).toISOString().replace(".000Z", "Z");
  return { block: found.n, text: asked.text, lead: `For ${asked.day}, read at block ${found.n}`,
    note: `Block ${found.n} (timestamp ${stamp}) is the first on ${label} at or after 00:00 UTC on ${asked.day}, which is the convention used for a date.` };
}
