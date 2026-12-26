/**
 * An SPL token's supply, for a mint address: `getTokenSupply` at finalized commitment. Solana mints were refused as
 * not EVM, while they are a standing share of TOKEN_TOTAL_SUPPLY questions (feed, 2026-12-23 to -25).
 */
import type { TokenSupplyResult } from "./token-supply";
import { units } from "./token-supply";

const TIMEOUT_MS = Number(process.env.TOKEN_SUPPLY_TIMEOUT_MS ?? 2_500);
/** Public and keyless. Solana Labs' own endpoint is left out: its docs say it is not for production use (read 2026-12-26). */
const URLS = ["https://solana.api.pocket.network"];
const MINT = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;

/** The Solana mint written in the request, or null. A Tron address (34 characters from "T") is not one. Pure. */
export function solanaMint(text: string): string | null {
  return (text.match(MINT) ?? []).find((m) => !/^0x/i.test(m) && !(m.length === 34 && m.startsWith("T")) && /\d/.test(m) && /[a-z]/.test(m) && /[A-Z]/.test(m)) ?? null;
}

interface Reply { result?: { context?: { slot?: number }; value?: { amount?: string; decimals?: number } }; error?: { code?: number; message?: string } }

/** `symbol`: given when the mint was found by the symbol asked, and then named in the answer. */
export async function solanaSupply(mint: string, base: TokenSupplyResult, symbol: string | null = null): Promise<TokenSupplyResult> {
  for (const url of URLS) {
    let body: Reply;
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenSupply", params: [mint, { commitment: "finalized" }] }) });
      body = (await r.json()) as Reply;
    } catch {
      continue;
    }
    // The same code also carries a provider's own refusal ("Indexed requests require a personal token"), which says nothing of the mint.
    if (body.error?.code === -32602 && /find account|not a token/i.test(body.error.message ?? "")) {
      return { ...base, chain: "solana", token_address: mint, verdict: "not_a_token", confidence: 0.9, error: "not_a_token",
        reason: `${mint} is not an SPL token mint on Solana, so it has no token supply.` };
    }
    const value = body.result?.value;
    if (!value || !/^\d+$/.test(value.amount ?? "") || !Number.isInteger(value.decimals)) continue;
    const total = units(BigInt(value.amount!), value.decimals!);
    const slot = body.result?.context?.slot ?? null;
    return { ...base, chain: "solana", token_address: mint, symbol, decimals: value.decimals!, total_supply: total, total_supply_raw: value.amount!,
      block_number: slot, providers: [{ provider: new URL(url).hostname, total_supply_raw: value.amount! }], verdict: "verified", confidence: 0.85,
      source: "Solana JSON-RPC getTokenSupply (finalized)",
      reason: `The total supply of ${symbol ? `${symbol} (mint ${mint})` : mint} on Solana${slot === null ? "" : ` at slot ${slot}`} is ${Number(total).toLocaleString("en-US", { maximumFractionDigits: value.decimals })} ${symbol ?? "tokens"} (exact: ${total}), read with getTokenSupply from one RPC provider (${new URL(url).hostname}).` };
  }
  return { ...base, chain: "solana", token_address: mint, verdict: "unknown", confidence: 0, error: "upstream_unavailable",
    reason: `Unknown: the Solana RPC did not return the supply of ${mint}.` };
}
