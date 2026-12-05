/**
 * A transaction as Blockscout's index has it. Its own module so that a route which only needs this declares only Blockscout
 * in the source ledger, not everything the on-chain metric reader can reach.
 */
export interface BlockscoutTransferLog { token: string; symbol: string | null; from: string; to: string; amount: string | null; amount_raw: string | null; token_id: string | null; log_index: number }

/** An exact decimal string for a raw token amount. */
function units(raw: bigint, decimals: number): string {
  const s = raw.toString().padStart(decimals + 1, "0");
  const whole = decimals ? s.slice(0, -decimals) : s;
  const frac = decimals ? s.slice(-decimals).replace(/0+$/, "") : "";
  return `${whole}${frac ? `.${frac}` : ""}`;
}

/** Blockscout hosts that index a chain's transactions independently of its RPC nodes (the same hosts contractactivity.ts reads). */
export const BLOCKSCOUT: Record<string, string> = {
  ethereum: "eth.blockscout.com", base: "base.blockscout.com", arbitrum: "arbitrum.blockscout.com",
  optimism: "optimism.blockscout.com", polygon: "polygon.blockscout.com",
};

interface BlockscoutTx { from?: { hash?: string }; to?: { hash?: string } | null; value?: string; status?: string; result?: string; block_number?: number; block?: number; gas_used?: string; fee?: { value?: string } }
interface BlockscoutTransfer { from?: { hash?: string }; to?: { hash?: string }; log_index?: number; token?: { address_hash?: string; address?: string; symbol?: string | null; decimals?: string | null; type?: string };
  total?: { value?: string; token_id?: string; decimals?: string | null } }

/**
 * The transaction as Blockscout's index has it, for when the RPC nodes answered but hold no receipt. Free public nodes prune
 * old receipts, so "no receipt" there does not mean "not on this chain": a 2024 transaction answered "not on this chain or
 * not yet mined" (production audit, 2026-12-05). Null when Blockscout has no such transaction or does not answer.
 */
export async function blockscoutReceipt(chain: string, tx: string): Promise<{ block: number; gas: bigint; status: "success" | "reverted" | null; fee: bigint | null; transfers: BlockscoutTransferLog[]; from: string | null; to: string | null; valueWei: bigint | null } | null> {
  const host = BLOCKSCOUT[chain];
  if (!host) return null;
  const get = async (path: string): Promise<unknown> => {
    const r = await fetch(`https://${host}/api/v2/transactions/${tx}${path}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(4_000) });
    return r.ok ? r.json() : null;
  };
  try {
    const [t, tt] = await Promise.all([get("") as Promise<BlockscoutTx | null>, get("/token-transfers").catch(() => null) as Promise<{ items?: BlockscoutTransfer[] } | null>]);
    const block = t?.block_number ?? t?.block;
    if (!t || typeof block !== "number" || !/^\d+$/.test(String(t.gas_used ?? ""))) return null;
    const transfers: BlockscoutTransferLog[] = (tt?.items ?? []).filter((i) => i.token?.type === "ERC-20" || i.token?.type === "ERC-721").slice(0, 10).map((i) => {
      const nft = i.token?.type === "ERC-721";
      const raw = !nft && /^\d+$/.test(String(i.total?.value ?? "")) ? BigInt(i.total!.value!) : null;
      const dec = i.token?.decimals != null && /^\d+$/.test(i.token.decimals) ? Number(i.token.decimals) : null;
      return { token: i.token?.address_hash ?? i.token?.address ?? "", symbol: i.token?.symbol ?? null, from: i.from?.hash ?? "", to: i.to?.hash ?? "", log_index: i.log_index ?? 0,
        amount_raw: raw?.toString() ?? null, amount: raw === null ? null : dec === null ? raw.toString() : units(raw, dec), token_id: nft ? (i.total?.token_id ?? null) : null };
    });
    const fee = /^\d+$/.test(String(t.fee?.value ?? "")) ? BigInt(t.fee!.value!) : null;
    return { block, gas: BigInt(t.gas_used!), status: t.result === "success" ? "success" : t.result ? "reverted" : null, fee, transfers,
      from: t.from?.hash ?? null, to: t.to?.hash ?? null, valueWei: /^\d+$/.test(String(t.value ?? "")) ? BigInt(t.value!) : null };
  } catch {
    return null;
  }
}
