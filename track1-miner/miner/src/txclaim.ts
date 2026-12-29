/**
 * A transfer verification compares a claim with the chain. "Did transaction 0x… transfer 5 ETH?" was answered with the
 * transaction's own value and the word "confirmed", never with whether 5 ETH was what moved: a 0.44 ETH transfer read
 * as a confirmed 5 ETH one (G423, 2026-12-05 audit). The claim is read from the question, compared with the amounts
 * and addresses the chain shows, and stated first.
 *
 * Token transfers are events a contract chooses to emit, so they are trusted only as far as the contract is: a token's
 * own `symbol()` is whatever it declares (a fake "USDC" is one deployment away), and a Transfer event's parties are
 * whatever it logs. A claim about a listed token (known-tokens.ts) is matched on that token's canonical contract, never
 * on its symbol; a claim about an unlisted one, or about parties seen only in a token's events, is reported as not
 * established rather than as a match. A transfer the answer could not read in full is not judged either way.
 */
import type { TxResult } from "./onchain";
import { KNOWN_TOKENS } from "./known-tokens";

export interface TransferClaim {
  /** The amount as written, its decimal places, and the symbol claimed. */
  amount?: { text: string; value: number; places: number; symbol: string };
  from?: string;
  to?: string;
}

/** Bridged USDC, a different contract from Circle's native one on the same chain (Circle's "bridged USDC" list). */
const BRIDGED: Record<string, { name: string; token: string }> = {
  polygon: { name: "USDC.e", token: "0x2791bca1f2de4661ed88a30c99a7a9449aa84174" }, arbitrum: { name: "USDC.e", token: "0xff970a61a04b1ca14834a43f5de4533ebddb5cc8" },
  optimism: { name: "USDC.e", token: "0x7f5c764cbc14f9669b88837ca1490cca17c31607" }, base: { name: "USDbC", token: "0xd9aaec86b65d86f6a7b5b1b0c42ffa531710b6ca" },
};

const NATIVE = new Set(["ETH", "ETHER", "POL", "MATIC", "BNB", "AVAX"]);
const SYMBOLS = new Set([...NATIVE, ...Object.values(KNOWN_TOKENS).flatMap((t) => Object.keys(t)), "WBTC", "LINK", "USDC.E", "USDBC"]);

/** The amount, symbol and parties a question claims for a transfer, or null when it claims none. Pure. */
export function claimedTransfer(text: string): TransferClaim | null {
  const s = String(text ?? "");
  const claim: TransferClaim = {};
  for (const m of s.matchAll(/(?<![\w.])(\d[\d,]*(?:\.\d+)?)\s*(k|m|million|thousand)?\s*([A-Za-z]{2,6}(?:\.e)?)\b/g)) {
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
  const to = s.match(/\b(?:to|recipient|received\s+by)\s+(0x[0-9a-fA-F]{40})\b/i)?.[1]
    ?? s.match(/\b(?:paid|sent)\s+(?:us|me)\b[^?]{0,60}?\b(?:at|on)\s+(0x[0-9a-fA-F]{40})\b/i)?.[1];
  if (from) claim.from = from.toLowerCase();
  if (to) claim.to = to.toLowerCase();
  return claim.amount || claim.from || claim.to ? claim : null;
}

/**
 * A claimed figure equals the chain's when it agrees to the places it was written with ("0.444678" for 0.4446776923).
 * A whole number is exact: 5 ETH is not 4.6 ETH.
 */
export function sameAmount(claimed: { value: number; places: number }, actual: string): boolean {
  const a = Number(actual);
  if (!Number.isFinite(a)) return false;
  if (claimed.places === 0) return Math.abs(a - claimed.value) <= 1e-9 * Math.max(1, claimed.value);
  return Math.abs(a - claimed.value) <= 0.5 * 10 ** -claimed.places + 1e-12 * Math.max(1, claimed.value);
}

export interface ClaimCheck { claimed: string; matches: boolean | null; actual: string }
type Checked = TxResult & { claim_check?: ClaimCheck; claim_holds?: boolean | null };

/** The canonical contract of a listed token on this chain, lowercased, or null. */
const canonical = (chain: string | null, symbol: string): string | null => symbol === "USDC.E" || symbol === "USDBC" ? BRIDGED[chain ?? ""]?.token ?? null : KNOWN_TOKENS[chain ?? ""]?.[symbol]?.toLowerCase() ?? null;

/**
 * The result with the claim compared and stated first; `claim_holds` is true, false, or null when it cannot be
 * established. Unchanged when the transaction was not read or there is no claim.
 */
export function applyClaim(r: TxResult, claim: TransferClaim | null): Checked {
  const t = r.transaction;
  if (!claim || !t || (r.verdict !== "confirmed" && r.verdict !== "reverted")) return r;
  const where = t.block_number === null ? "" : ` (block ${t.block_number} on ${r.chain})`;
  const claimedText = [claim.amount?.text, claim.from ? `from ${claim.from}` : "", claim.to ? `to ${claim.to}` : ""].filter(Boolean).join(" ");
  const done = (holds: boolean | null, actual: string, head: string): Checked =>
    ({ ...r, claim_holds: holds, claim_check: { claimed: claimedText, matches: holds, actual }, reason: `${head} ${r.reason}` });
  if (r.verdict === "reverted") return done(false, "reverted: nothing moved", `No: the transaction reverted${where}, so the claimed transfer (${claimedText}) did not happen.`);

  const all = t.token_transfer_details ?? [];
  // Whether every Transfer event was read, with a symbol and an exact amount: only then can "no such transfer" be said.
  const complete = (t.token_transfers ?? 0) <= all.length && all.every((d) => d.symbol !== null && d.amount !== null);
  const trusted = all.filter((d) => d.token === BRIDGED[r.chain ?? ""]?.token || Object.values(KNOWN_TOKENS[r.chain ?? ""] ?? {}).some((a) => a.toLowerCase() === d.token));
  const problems: string[] = [];
  const unestablished: string[] = [];
  let actual = `${t.value} ${t.symbol}`;
  let from: string = t.from, to: string | null = t.to;

  if (claim.amount) {
    const c = claim.amount;
    const chainCoin = t.symbol === c.symbol || (c.symbol === "ETHER" && t.symbol === "ETH") || (c.symbol === "MATIC" && t.symbol === "POL");
    if (NATIVE.has(c.symbol)) {
      // The chain's own coin is the transaction's value; a wrapped token is another asset and is not read as it.
      if (chainCoin && sameAmount(c, t.value)) { /* holds */ }
      else if (chainCoin) problems.push(`it moved ${t.value} ${t.symbol}, not ${c.text}`);
      else problems.push(`${r.chain} has no ${c.symbol} coin (its own is ${t.symbol}); the transaction moved ${t.value} ${t.symbol}`);
    } else {
      const canon = canonical(r.chain, c.symbol);
      const named = all.filter((d) => d.symbol?.toUpperCase() === c.symbol);
      const real = canon ? all.filter((d) => d.token === canon) : [];
      const hit = real.find((d) => d.amount !== null && sameAmount(c, d.amount));
      if (canon) {
        if (hit) { actual = `${hit.amount} ${c.symbol}`; from = hit.from; to = hit.to; }
        else if (real.length) {
          actual = real.map((d) => `${d.amount ?? "an unreadable amount of"} ${c.symbol}`).join(", ");
          // The claimed token moved once: that transfer's parties are the ones the claim is about, not the envelope's (H079).
          if (real.length === 1) { from = real[0]!.from; to = real[0]!.to; }
          // An amount that could not be read is not a different amount (review, 2026-12-05).
          if (real.some((d) => d.amount === null)) unestablished.push(`a transfer of ${c.symbol} in it could not be read in full`);
          else problems.push(`it transferred ${actual}, not ${c.text}`);
        }
        else if (complete) {
          actual = all.length ? all.map((d) => `${d.amount} ${d.symbol} (contract ${d.token})`).join(", ") : `${t.value} ${t.symbol} and no token`;
          const fake = named.filter((d) => d.token !== canon);
          const bridged = c.symbol === "USDC" ? all.find((d) => d.token === BRIDGED[r.chain ?? ""]?.token) : undefined;
          if (bridged) {
            // Real money in another contract: "not the real USDC" was said of it.
            actual = `${bridged.amount} ${BRIDGED[r.chain!]!.name}`; from = bridged.from; to = bridged.to;
            problems.push(`it moved ${actual}, the bridged token (contract ${bridged.token}), not Circle's native USDC (${canon})`);
          } else problems.push(fake.length ? `the ${c.symbol} in it is a token named ${c.symbol} at contract ${fake[0]!.token}, not the real ${c.symbol} (${canon})` : `it transferred no ${c.symbol} (${actual})`);
        } else unestablished.push(`not every transfer in the receipt could be read, so a transfer of ${c.symbol} cannot be ruled out`);
      } else {
        // An unlisted token: its symbol is only what its contract declares.
        const same = named.find((d) => d.amount !== null && sameAmount(c, d.amount));
        if (same) { actual = `${same.amount} ${same.symbol} (contract ${same.token})`; from = same.from; to = same.to;
          unestablished.push(`${c.symbol} is not a token whose contract this endpoint can authenticate: the transfer is of a token that calls itself ${c.symbol} (contract ${same.token}), which is not proof it is the one meant`); }
        else if (complete) problems.push(`it transferred no token named ${c.symbol} for ${c.text}`);
        else unestablished.push(`not every transfer in the receipt could be read, so a transfer of ${c.symbol} cannot be ruled out`);
      }
    }
  }
  // Parties. With an amount claim they are the matched transfer's (authentic only for a listed token); with none, the
  // transaction's own, and a token event's only when the token is a listed one.
  const own = { from: [t.from], to: [t.to].filter((x): x is string => x !== null) };
  const viaToken = { from: trusted.map((d) => d.from), to: trusted.map((d) => d.to) };
  const seenOnly = { from: all.filter((d) => !trusted.includes(d)).map((d) => d.from), to: all.filter((d) => !trusted.includes(d)).map((d) => d.to) };
  for (const side of ["from", "to"] as const) {
    const want = claim[side];
    if (!want) continue;
    const have = claim.amount ? [side === "from" ? from : to].filter((x): x is string => x !== null) : [...own[side], ...viaToken[side]];
    if (have.includes(want)) continue;
    if (!claim.amount && seenOnly[side].includes(want)) unestablished.push(`${want} appears as ${side === "from" ? "sender" : "recipient"} only in a Transfer event of a token whose contract is not listed, and an event states only what its contract chooses to log`);
    else problems.push(`the ${side === "from" ? "sender" : "recipient"} was ${(side === "from" ? from : to) ?? "a new contract"}, not ${want}`);
  }
  const asksCoin = claim.amount && NATIVE.has(claim.amount.symbol) && (claim.amount.symbol === t.symbol || (claim.amount.symbol === "ETHER" && t.symbol === "ETH") || (claim.amount.symbol === "MATIC" && t.symbol === "POL"));
  if (problems.length && asksCoin && t.contract_called)
    return done(null, actual, `Not established (${claimedText}): the transaction itself carried ${t.value} ${t.symbol} and ran contract code, and coin a contract passes on does not appear in its receipt${where}.`);
  if (problems.length) return done(false, actual, `No: the claim does not hold (${claimedText}): ${problems.join("; ")}${where}.`);
  if (unestablished.length) return done(null, actual, `Not established (${claimedText}): ${unestablished.join("; ")}.`);
  return done(true, actual, `Yes: the claim holds (${claimedText}): the chain shows ${actual} from ${from} to ${to ?? "a new contract"}${where}.`);
}

/**
 * A verification with no claim to compare: what moved, from whom to whom, before the block's provenance. The first
 * sentence used to give the block hash and the nodes that agreed on it, and no amount (2026-12-26). Pure.
 */
export function transferAnswer(r: Checked): Checked & { answer?: string } {
  const t = r.transaction;
  if (!t || r.claim_check || (r.verdict !== "confirmed" && r.verdict !== "reverted")) return r;
  const at = `${t.block_number === null ? "" : ` in block ${t.block_number}`} on ${r.chain}`;
  if (r.verdict === "reverted") return { ...r, answer: `Not transferred: transaction ${r.hash} reverted${at}, so nothing moved.` };
  const tokens = (t.token_transfer_details ?? []).filter((d) => d.amount !== null && d.symbol);
  const shown = tokens.slice(0, 2).map((d) => `${d.amount} ${d.symbol} from ${d.from} to ${d.to}`);
  const more = (t.token_transfers ?? 0) - shown.length;
  const coin = `${t.value} ${t.symbol} from ${t.from} to ${t.to ?? "a new contract"}`;
  const moved = !shown.length ? coin : Number(t.value) > 0 ? `${coin}; and in tokens ${shown.join("; ")}` : shown.join("; ");
  return { ...r, answer: `Confirmed: transaction ${r.hash} succeeded${at}. It moved ${moved}${shown.length && more > 0 ? `, and ${more} other token transfer${more === 1 ? "" : "s"}` : ""}.` };
}
