/**
 * "What is the native balance of 0x… on ethereum at block 26662774, and on base at block 72366649?" The two balances, each at its own
 * block. It was answered with whether the address holds contract code at the latest block (2026-12-26), which is neither the
 * quantity nor the blocks asked.
 */
import { chainLabel } from "./holders";
import { verifyOnchainMetric } from "./onchain-metric";
import type { StateResult } from "./chainstate";

const CHAIN = "ethereum|base|arbitrum|optimism|polygon";

export interface Pinned { address: string; at: Array<{ chain: string; block: number }> }

/** Null unless the question asks a balance of one address on two or more chains with a block for each. Pure. */
export function pinnedAsk(question: string): Pinned | null {
  if (!/\bbalances?\b/i.test(question)) return null;
  const address = [...new Set((question.match(/\b0x[0-9a-fA-F]{40}\b/g) ?? []).map((a) => a.toLowerCase()))];
  const at = [...question.matchAll(new RegExp(`\\b(${CHAIN})\\b\\s*(?:mainnet|one|pos)?\\s*(?:,|\\()?\\s*(?:at\\s+)?(?:block|height)\\s*(?:number|height)?\\s*#?\\s*([\\d,]{1,14})`, "gi"))]
    .map((m) => ({ chain: m[1]!.toLowerCase(), block: Number(m[2]!.replace(/,/g, "")) })).filter((x) => Number.isSafeInteger(x.block));
  return address.length === 1 && new Set(at.map((x) => x.chain)).size >= 2 ? { address: address[0]!, at: at.slice(0, 3) } : null;
}

export async function pinnedBalances(p: Pinned): Promise<StateResult> {
  const read = await Promise.all(p.at.map((x) => verifyOnchainMetric("", x.chain, String(x.block), p.address, "balance").catch(() => null)));
  const wei = read.map((r) => (r && r.metric === "native_balance" && r.verdict === "verified" && typeof r.value_raw === "string" ? r.value_raw : null));
  const each = p.at.map((x, i) => `${wei[i] === null ? "not read" : `${wei[i]} wei`} on ${chainLabel(x.chain)} at block ${x.block.toLocaleString("en-US")}`);
  const base = { address: p.address, chains: p.at.map((x) => x.chain), balances: p.at.map((x, i) => ({ chain: x.chain, block_number: x.block, balance_wei: wei[i]!, provider: read[i]?.source ?? null })) };
  if (wei.some((w) => w === null)) {
    const reason = `Not established: the native balance of ${p.address} is ${each.join(" and ")}. A public archive node did not serve every block asked, and the latest block is not put in its place.`;
    return { ...base, verdict: "unknown", confidence: 0, error: "upstream_unavailable", consistent: null, status: "unknown", summary: reason, reason } as StateResult;
  }
  const same = wei.every((w) => w === wei[0]);
  const reason = `${same ? "Equal" : "Different"}: the native balance of ${p.address} is ${each.join(" and ")}.`;
  return { ...base, verdict: same ? "verified" : "mismatch", confidence: 0.9, consistent: same, status: same ? "consistent" : "inconsistent", summary: reason,
    reason: `${reason} Each was read at the block named, not at the latest one. The coin on each chain is a separate balance, so equality is a comparison of the two figures and not a proof that the chains agree.` } as StateResult;
}
