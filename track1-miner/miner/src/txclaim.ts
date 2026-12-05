/**
 * A transfer verification compares a claim with the chain. "Did transaction 0x… transfer 5 ETH?" was answered with the
 * transaction's own value and the word "confirmed", never with whether 5 ETH was what moved: a 0.44 ETH transfer read
 * as a confirmed 5 ETH one (G423, 2026-12-05 audit). The claim is read from the question, compared with the amounts
 * and addresses the chain shows, and stated first.
 */
import type { TxResult } from "./onchain";
import { KNOWN_TOKENS } from "./known-tokens";

export interface TransferClaim {
  /** The amount as written, its decimal places, and the symbol claimed. */
  amount?: { text: string; value: number; places: number; symbol: string };
  from?: string;
  to?: string;
}

const NATIVE = new Set(["ETH", "ETHER", "POL", "MATIC", "BNB", "AVAX"]);
const SYMBOLS = new Set([...NATIVE, ...Object.values(KNOWN_TOKENS).flatMap((t) => Object.keys(t)), "WBTC", "LINK"]);

/** The amount, symbol and parties a question claims for a transfer, or null when it claims none. Pure. */
export function claimedTransfer(text: string): TransferClaim | null {
  const s = String(text ?? "");
  const claim: TransferClaim = {};
  for (const m of s.matchAll(/(?<![\w.])(\d[\d,]*(?:\.\d+)?)\s*(k|m|million|thousand)?\s*([A-Za-z]{2,6})\b/g)) {
    const symbol = m[3]!.toUpperCase();
    if (!SYMBOLS.has(symbol)) continue;
    const raw = m[1]!.replace(/,/g, "");
    const mult = /^k|^t/i.test(m[2] ?? "") ? 1e3 : /^m/i.test(m[2] ?? "") ? 1e6 : 1;
    const value = Number(raw) * mult;
    if (!Number.isFinite(value) || value < 0) continue;
    claim.amount = { text: `${m[1]}${m[2] ? ` ${m[2]}` : ""} ${m[3]}`, value, places: (raw.split(".")[1] ?? "").length, symbol };
    break;
  }
  const from = s.match(/\bfrom\s+(0x[0-9a-fA-F]{40})\b/)?.[1];
  const to = s.match(/\b(?:to|recipient|received\s+by)\s+(0x[0-9a-fA-F]{40})\b/i)?.[1];
  if (from) claim.from = from.toLowerCase();
  if (to) claim.to = to.toLowerCase();
  return claim.amount || claim.from || claim.to ? claim : null;
}

/** A claimed figure equals the chain's when it agrees to the places it was written with ("0.444678" for 0.4446776923). */
export function sameAmount(claimed: { value: number; places: number }, actual: string): boolean {
  const a = Number(actual);
  return Number.isFinite(a) && Math.abs(a - claimed.value) <= 0.5 * 10 ** -claimed.places + 1e-12 * Math.max(1, claimed.value);
}

export interface ClaimCheck { claimed: string; matches: boolean | null; actual: string }

/**
 * The result with the claim compared and stated first. Unchanged when the transaction was not read, and when the
 * claim names nothing the chain shows (a symbol with no transfer of it is a mismatch; an unreadable one is not judged).
 */
export function applyClaim(r: TxResult, claim: TransferClaim | null): TxResult & { claim_check?: ClaimCheck } {
  const t = r.transaction;
  if (!claim || !t || (r.verdict !== "confirmed" && r.verdict !== "reverted")) return r;
  const claimedText = [claim.amount?.text, claim.from ? `from ${claim.from}` : "", claim.to ? `to ${claim.to}` : ""].filter(Boolean).join(" ");
  if (r.verdict === "reverted") {
    return { ...r, claim_check: { claimed: claimedText, matches: false, actual: "reverted: nothing moved" },
      reason: `No: the transaction reverted, so the claimed transfer (${claimedText}) did not happen. ${r.reason}` };
  }
  const details = t.token_transfer_details ?? [];
  const problems: string[] = [];
  let actual = `${t.value} ${t.symbol}`;
  let from = t.from, to = t.to;
  if (claim.amount) {
    const c = claim.amount;
    const nativeClaim = NATIVE.has(c.symbol);
    if (nativeClaim) {
      const wrapped = details.filter((d) => d.symbol?.toUpperCase() === `W${c.symbol === "ETHER" ? "ETH" : c.symbol}`);
      const chainCoin = t.symbol === c.symbol || (c.symbol === "ETHER" && t.symbol === "ETH") || (c.symbol === "MATIC" && t.symbol === "POL");
      if (chainCoin && sameAmount(c, t.value)) { actual = `${t.value} ${t.symbol}`; }
      else if (wrapped.some((d) => d.amount !== null && sameAmount(c, d.amount))) {
        const d = wrapped.find((x) => x.amount !== null && sameAmount(c, x.amount))!;
        actual = `${d.amount} ${d.symbol}`; from = d.from; to = d.to;
      } else {
        actual = chainCoin ? `${t.value} ${t.symbol}` : `${t.value} ${t.symbol}${details.length ? ` and ${details.map((d) => `${d.amount ?? "?"} ${d.symbol ?? "tokens"}`).join(", ")}` : ""}`;
        problems.push(chainCoin ? `it moved ${t.value} ${t.symbol}, not ${c.text}` : `it moved no ${c.symbol} (${actual})`);
      }
    } else {
      const same = details.filter((d) => d.symbol?.toUpperCase() === c.symbol);
      const hit = same.find((d) => d.amount !== null && sameAmount(c, d.amount));
      if (hit) { actual = `${hit.amount} ${hit.symbol}`; from = hit.from; to = hit.to; }
      else if (same.length) { actual = same.map((d) => `${d.amount ?? "?"} ${d.symbol}`).join(", "); problems.push(`it transferred ${actual}, not ${c.text}`); }
      else if (details.length || (t.token_transfers ?? 0) > 0) { actual = details.map((d) => `${d.amount ?? "?"} ${d.symbol ?? "tokens"}`).join(", ") || "other tokens"; problems.push(`it transferred no ${c.symbol} (${actual})`); }
      else { actual = `${t.value} ${t.symbol}`; problems.push(`it transferred no ${c.symbol}: it moved ${t.value} ${t.symbol} and no token`); }
    }
  }
  // With no amount claimed, a party may be the transaction's or any decoded token transfer's.
  const senders = claim.amount ? [from] : [t.from, ...details.map((d) => d.from)];
  const recipients = claim.amount ? [to] : [t.to, ...details.map((d) => d.to)];
  if (claim.from && !senders.includes(claim.from)) problems.push(`the sender was ${from}, not ${claim.from}`);
  if (claim.to && !recipients.includes(claim.to)) problems.push(`the recipient was ${to ?? "a new contract"}, not ${claim.to}`);
  const matches = problems.length === 0;
  return { ...r, claim_check: { claimed: claimedText, matches, actual },
    reason: matches
      ? `Yes: the claim holds (${claimedText}): the chain shows ${actual} from ${from} to ${to ?? "a new contract"}. ${r.reason}`
      : `No: the claim does not hold (${claimedText}): ${problems.join("; ")}. ${r.reason}` };
}
