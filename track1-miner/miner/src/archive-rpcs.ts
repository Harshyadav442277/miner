/**
 * RPCs that answered `eth_call` at block 20,000,000 without a key (read from a browser on 2026-12-25), tried beside the
 * usual list when a past block is asked for: publicnode refuses old state there.
 */
import { RPCS } from "./wallet";

const ARCHIVE: Record<string, string[]> = {
  ethereum: ["https://eth.drpc.org", "https://1rpc.io/eth", "https://eth.merkle.io"],
  base: ["https://mainnet.base.org", "https://base.drpc.org"],
};

/** The chain's RPCs with the archive ones first, each once. */
export const pastRpcs = (chain: string): string[] => [...new Set([...(ARCHIVE[chain] ?? []), ...(RPCS[chain] ?? [])])];
