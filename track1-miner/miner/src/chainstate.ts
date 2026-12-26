/**
 * CROSS_CHAIN_STATE_VERIFY without a bridge message: two checks made from public RPC reads alone.
 *
 * 1. One address on two or more chains: is a contract there, is the bytecode the same, what token does it say it is.
 * 2. An Ethereum block header as Base or OP Mainnet holds it. Both keep the latest L1 block they derived from in the
 *    `L1Block` predeploy; its number and hash are read there and compared with the block Ethereum itself reports.
 *    Checked by hand on 2026-12-25: Base held 0x75eee531... for L1 block 26,708,281 and Ethereum reported the same.
 *
 * A proxy's bytecode is the same whatever it delegates to, so the implementation slots are read and the code behind them
 * is compared as well.
 *
 * "Compare contract state of 0xA0b8... across ethereum and base" answered no_reference on production (2026-12-25).
 */
import { createHash } from "node:crypto";
import type { CrossChainIntentFields, CrossChainResult } from "./crosschain";
import { KNOWN_TOKENS } from "./known-tokens";
import { RPCS } from "./wallet";
import { abiText } from "./wallet-tokens";

const TIMEOUT_MS = 4_000;
/** The same predeploy on every OP Stack chain (specs.optimism.io, "L1 Attributes Predeployed Contract"). */
const L1_BLOCK = "0x4200000000000000000000000000000000000015";
/** EIP-1967's implementation slot, and the earlier OpenZeppelin one that USDC's proxy still uses. */
const IMPLEMENTATION_SLOTS = ["0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
  "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3"];
const OP_STACK = new Set(["base", "optimism"]);
const LABEL: Record<string, string> = { ethereum: "Ethereum", base: "Base", arbitrum: "Arbitrum One", optimism: "OP Mainnet", polygon: "Polygon", bsc: "BNB Smart Chain" };
const COIN: Record<string, string> = { polygon: "POL", bsc: "BNB" };

type Call = [method: string, params: unknown[]];
export type StateResult = CrossChainResult & CrossChainIntentFields & { states?: ContractState[]; header?: HeaderCheck };

export interface ContractState {
  chain: string; block: number; is_contract: boolean; code_bytes: number; code_sha256: string | null;
  nonce: number; native_balance: number; symbol: string | null; decimals: number | null;
  /** The address in a proxy's implementation slot, and the hash of the code there (null when it could not be read). */
  implementation?: string | null; implementation_sha256?: string | null;
  /** An EIP-7702 delegated account: the address it delegates to. It is an account, not a contract. */
  delegated_to?: string;
}
export interface HeaderCheck {
  l2: string; l2_block: number; l1_block: number; l1_hash_on_l2: string; l1_hash_on_ethereum: string; state_root: string | null; match: boolean;
}

/** The results in order, each null when that call reverted; null when no endpoint answered the batch. */
async function batch(chain: string, calls: Call[]): Promise<Array<unknown> | null> {
  for (const url of RPCS[chain] ?? []) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS / 2),
        body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))) });
      const body = res.ok ? await res.json() as Array<{ id: number; result?: unknown }> : null;
      if (!Array.isArray(body) || body.length !== calls.length) continue;
      const out = calls.map((_, id) => body.find((b) => b.id === id)?.result ?? null);
      if (typeof out[0] === "string") return out;
    } catch { /* the next endpoint */ }
  }
  return null;
}

const num = (hex: unknown): number => (typeof hex === "string" && /^0x[0-9a-f]+$/i.test(hex) ? Number(BigInt(hex)) : 0);

const sha256 = (hex: string): string => createHash("sha256").update(Buffer.from(hex, "hex")).digest("hex");

async function readState(chain: string, address: string): Promise<ContractState | null> {
  const r = await batch(chain, [["eth_blockNumber", []], ["eth_getCode", [address, "latest"]], ["eth_getTransactionCount", [address, "latest"]],
    ["eth_getBalance", [address, "latest"]], ["eth_call", [{ to: address, data: "0x95d89b41" }, "latest"]], ["eth_call", [{ to: address, data: "0x313ce567" }, "latest"]],
    ...IMPLEMENTATION_SLOTS.map((slot): Call => ["eth_getStorageAt", [address, slot, "latest"]])]);
  if (!r || typeof r[1] !== "string") return null;
  const raw = r[1].slice(2).toLowerCase();
  // 0xef0100 plus an address is a wallet's delegation designator, not contract code.
  const delegated = /^ef0100[0-9a-f]{40}$/.test(raw) ? `0x${raw.slice(6)}` : undefined;
  const code = delegated ? "" : raw;
  const decimals = typeof r[5] === "string" && r[5].length === 66 ? num(r[5]) : null;
  const slot = code ? [r[6], r[7]].find((v): v is string => typeof v === "string" && /^0x0{24}[0-9a-f]{40}$/i.test(v) && !/^0x0+$/.test(v)) : undefined;
  const implementation = slot ? `0x${slot.slice(-40)}` : null;
  // The batch helper needs a string first result, so the block number leads this read too.
  const behind = implementation ? await batch(chain, [["eth_blockNumber", []], ["eth_getCode", [implementation, "latest"]]]) : null;
  const inner = typeof behind?.[1] === "string" && behind[1].length > 2 ? behind[1].slice(2).toLowerCase() : null;
  return { chain, ...(delegated ? { delegated_to: delegated } : {}), implementation, implementation_sha256: inner ? sha256(inner) : null, block: num(r[0]), is_contract: code.length > 0, code_bytes: code.length / 2,
    code_sha256: code ? sha256(code) : null, nonce: num(r[2]), native_balance: num(r[3]) / 1e18,
    symbol: code ? abiText(r[4]) : null, decimals: code && decimals !== null && decimals <= 36 ? decimals : null };
}

const describe = (s: ContractState): string => {
  const at = `On ${LABEL[s.chain]} (block ${s.block.toLocaleString("en-US")})`;
  const coin = `${Number(s.native_balance.toPrecision(6))} ${COIN[s.chain] ?? "ETH"}`;
  if (s.delegated_to) return `${at} it is a wallet (externally owned account) with an EIP-7702 delegation to ${s.delegated_to}, not a contract, and holds ${coin}.`;
  if (!s.is_contract) return `${at} the address has no contract code and holds ${coin}.`;
  const token = s.symbol ? `, reporting the symbol ${s.symbol}${s.decimals !== null ? ` with ${s.decimals} decimals` : ""}` : "";
  const proxy = !s.implementation ? "" : ` It is a proxy to ${s.implementation}${s.implementation_sha256 ? ` (code sha256 ${s.implementation_sha256.slice(0, 12)})` : ""}.`;
  return `${at} it is a contract with ${s.code_bytes.toLocaleString("en-US")} bytes of code, nonce ${s.nonce}${token}.${proxy}`;
};

/**
 * What the reads say. `consistent` is the same code on every chain, the code behind a proxy included; balances and
 * nonces differ by nature. Pure.
 */
export function compareStates(address: string, states: ContractState[]): StateResult {
  const with_ = states.filter((s) => s.is_contract), without = states.filter((s) => !s.is_contract);
  const names = (list: ContractState[]): string => list.map((s) => `${LABEL[s.chain]} (block ${s.block.toLocaleString("en-US")})`).join(" and ");
  const same = with_.length === states.length && new Set(states.map((s) => s.code_sha256)).size === 1;
  const proxies = same && states.some((s) => s.implementation);
  const unread = proxies && states.some((s) => s.implementation && !s.implementation_sha256);
  const behind = !proxies || unread || new Set(states.map((s) => s.implementation_sha256 ?? "none")).size === 1;
  const lead = !with_.length ? `Consistent: ${address} has no contract code on ${names(states)}, so it is not a contract on any of them${states.some((s) => s.delegated_to) ? ": it is a wallet with an EIP-7702 delegation" : ""}.`
    : without.length ? `Not consistent: ${address} is a contract on ${names(with_)} and has no contract code on ${names(without)}.`
    : !same ? `Not consistent: ${address} is a contract on ${names(states)}, but its bytecode differs between them.`
    : !behind ? `Not consistent: ${address} is a proxy with identical bytecode on ${names(states)}, but the implementations it points to run different code.`
    : unread ? `Not settled: ${address} is a proxy with identical bytecode on ${names(states)}; the code of an implementation behind it could not be read, so that was not compared.`
    : proxies ? `Consistent: ${address} is a proxy with identical bytecode on ${names(states)}, and the implementations it points to run identical code.`
    : `Consistent: ${address} has identical contract bytecode on ${names(states)}.`;
  // USDC is a separate contract on each chain, so the counterpart is what the caller usually needs next.
  const symbol = with_.length ? Object.entries(KNOWN_TOKENS[with_[0]!.chain] ?? {}).find(([, a]) => a.toLowerCase() === address.toLowerCase())?.[0] : undefined;
  const elsewhere = symbol ? without.flatMap((s) => KNOWN_TOKENS[s.chain]?.[symbol] ? [`${symbol} on ${LABEL[s.chain]} is a different contract, ${KNOWN_TOKENS[s.chain]![symbol]}.`] : []) : [];
  const reason = [lead, ...states.map(describe), ...elsewhere,
    ...(same ? [`Identical bytecode does not mean identical storage.${proxies ? "" : " No EIP-1967 or OpenZeppelin implementation slot is set; other proxy patterns were not checked."}`] : [])].join(" ");
  const consistent = (same && behind) || !with_.length;
  // The proxy shells match, but what they run was not read on every chain: that is not a yes.
  const open = consistent && unread;
  return { verdict: open ? "unknown" : consistent ? "verified" : "mismatch", confidence: open ? 0.5 : 0.95, reason, address, status: open ? "not_verified" : consistent ? "consistent" : "inconsistent",
    chains: states.map((s) => s.chain), consistent: open ? null : consistent, summary: lead, states };
}

async function checkHeader(l2: string): Promise<StateResult> {
  const chains = ["ethereum", l2];
  const down = (who: string): StateResult => ({ verdict: "unknown", confidence: 0, error: "upstream_unavailable", address: null, status: "unknown", chains, consistent: null,
    reason: `The block header could not be compared because ${who} did not answer. This is an availability problem, not a mismatch.`, summary: `${who} did not answer, so no header was compared.` });
  const held = await batch(l2, [["eth_blockNumber", []], ["eth_call", [{ to: L1_BLOCK, data: "0x8381f58a" }, "latest"]], ["eth_call", [{ to: L1_BLOCK, data: "0x09bd5a60" }, "latest"]]]);
  if (!held || typeof held[1] !== "string" || typeof held[2] !== "string") return down(LABEL[l2]!);
  const n = num(held[1]), onL2 = held[2].toLowerCase();
  const own = await batch("ethereum", [["eth_blockNumber", []], ["eth_getBlockByNumber", [`0x${n.toString(16)}`, false]]]);
  const block = own?.[1] as { hash?: string; stateRoot?: string } | null | undefined;
  if (!block?.hash) return down("Ethereum");
  const match = block.hash.toLowerCase() === onL2;
  const at = `Ethereum block ${n.toLocaleString("en-US")}`;
  const lead = match ? `Verified: ${LABEL[l2]} holds the same hash for ${at} as Ethereum itself, ${onL2}.`
    : `Mismatch: ${LABEL[l2]} holds ${onL2} for ${at}, and Ethereum reports ${block.hash}.`;
  return { verdict: match ? "verified" : "mismatch", confidence: 0.95, address: onL2, status: match ? "consistent" : "inconsistent", chains, consistent: match, summary: lead,
    header: { l2, l2_block: num(held[0]), l1_block: n, l1_hash_on_l2: onL2, l1_hash_on_ethereum: block.hash, state_root: block.stateRoot ?? null, match },
    reason: `${lead} It was read from the L1Block contract ${L1_BLOCK} at ${LABEL[l2]} block ${num(held[0]).toLocaleString("en-US")}.` +
      `${match && block.stateRoot ? ` Ethereum gives that block the state root ${block.stateRoot}.` : ""}` +
      `${match ? "" : " A difference on the newest block can be an Ethereum reorganisation; ask again in a minute."}` +
      ` This compares one recent header read from public nodes. No Merkle-Patricia proof was checked, and ${LABEL[l2]}'s own state root was not verified on Ethereum.` };
}

const uncompared = (chains: string[], reason: string, error: string, address: string | null = null): StateResult =>
  ({ verdict: "insufficient_input", confidence: 0, error, address, status: "not_verified", chains, consistent: false, reason, summary: reason });

/** A listed token named by symbol on two or more chains: each chain's own contract is read. */
async function compareSymbol(symbol: string, chains: string[]): Promise<StateResult | null> {
  const listed = chains.filter((c) => KNOWN_TOKENS[c]?.[symbol]);
  if (listed.length < 2) return null;
  const states = await Promise.all(listed.map((c) => readState(c, KNOWN_TOKENS[c]![symbol]!)));
  const where = listed.map((c, i) => `${KNOWN_TOKENS[c]![symbol]} on ${LABEL[c]}${states[i] ? ` (block ${states[i]!.block.toLocaleString("en-US")})` : ""}`).join(" and ");
  const lead = `No: ${symbol} is not one contract across these chains: it is ${where}.`;
  const read = states.filter((s): s is ContractState => s !== null);
  return { verdict: "mismatch", confidence: 0.9, address: null, status: "inconsistent", chains: listed, consistent: false, summary: lead, states: read,
    reason: [lead, ...read.map(describe), "These are separate deployments with separate supplies."].join(" ") };
}

/** A block hash the caller supplies, against the header the layer 2 holds now and against Ethereum's own blocks. */
export async function checkSuppliedHash(question: string, chains: string[], hash: string): Promise<StateResult | null> {
  const l2 = chains.find((c) => OP_STACK.has(c));
  if (!l2 || !chains.includes("ethereum") || !/\bblock\s*hash\b|\bheader\b/i.test(question) || /\b(?:tx|transaction|guid|message)\b/i.test(question)) return null;
  const held = await checkHeader(l2);
  if (!held.header) return held;
  if (held.header.l1_hash_on_l2 === hash) return held;
  const own = await batch("ethereum", [["eth_blockNumber", []], ["eth_getBlockByHash", [hash, false]]]);
  if (!own) return held.header ? { ...held, verdict: "unknown", confidence: 0, consistent: null, error: "upstream_unavailable", reason: `Ethereum did not answer for the hash ${hash}, so it was not checked.`, summary: "Ethereum did not answer." } : held;
  const block = own[1] as { number?: string } | null;
  const now = `${LABEL[l2]} currently holds ${held.header.l1_hash_on_l2} for Ethereum block ${held.header.l1_block}`;
  const lead = !block?.number ? `No: Ethereum has no block with the hash ${hash}, so it is not a header ${LABEL[l2]} could hold; ${now}.`
    : `Not the one held now: ${hash} is Ethereum block ${num(block.number)}, while ${now}. Only that newest one is kept, so an older block cannot be checked.`;
  return { ...held, verdict: block?.number ? "unsupported" : "mismatch", confidence: 0.9, address: hash, status: block?.number ? "not_verified" : "inconsistent", consistent: false, reason: lead, summary: lead };
}

/** The check a question without a message reference asks for, or null when it asks for neither. */
export async function verifyChainState(question: string, chains: string[]): Promise<StateResult | null> {
  const readable = [...new Set(chains)].filter((c) => RPCS[c]);
  const address = question.match(/(?<![0-9a-zA-Z])0x[0-9a-fA-F]{40}(?![0-9a-zA-Z])/)?.[0];
  const short = question.match(/(?<![0-9a-zA-Z])0x([0-9a-zA-Z]{30,63})(?![0-9a-zA-Z])/);
  if (!address && short && readable.length >= 2) {
    return uncompared(readable, `${short[0]} is not a valid EVM address: it has ${short[1]!.length} characters after 0x and an address has exactly 40 hexadecimal ones, so nothing was compared.`, "invalid_address");
  }
  const other = question.match(/\b(solana|bitcoin|tron|avalanche|sui|aptos|zksync|linea|scroll)\b/i)?.[1];
  if (address && other) return uncompared(readable, `${other[0]!.toUpperCase()}${other.slice(1).toLowerCase()} is not a chain read here, so ${address} was not compared on it. Chains that are read: ${Object.values(LABEL).join(", ")}.`, "unsupported_chain", address);
  if (address && readable.length === 1 && /\b(?:compare|same|identical|consistent|match(?:es)?|across|both)\b/i.test(question)) {
    return uncompared(readable, `Only ${LABEL[readable[0]!]} was named, so there is nothing to compare ${address} against. Name a second chain: ${Object.values(LABEL).join(", ")}.`, "one_chain", address);
  }
  if (!address && readable.length >= 2 && /\bsame\s+(?:smart\s+)?(?:contract|address|token|bytecode|code)\b/i.test(question)) {
    const symbol = question.match(/\b(USDC|USDT|DAI|WETH|WBTC|LINK|UNI)\b/i)?.[1]?.toUpperCase();
    const named = symbol ? await compareSymbol(symbol, readable.slice(0, 4)) : null;
    if (named) return named;
  }
  if (address && readable.length >= 2) {
    const states = await Promise.all(readable.slice(0, 4).map((c) => readState(c, address)));
    const down = readable.slice(0, 4).filter((_, i) => !states[i]);
    if (!down.length) return compareStates(address, states as ContractState[]);
    const who = down.map((c) => LABEL[c]).join(" and ");
    return { verdict: "unknown", confidence: 0, error: "upstream_unavailable", address, status: "unknown", chains: readable, consistent: null,
      reason: `${address} could not be compared because ${who} did not answer. This is an availability problem, not a mismatch.`, summary: `${who} did not answer, so nothing was compared.` };
  }
  const l2 = readable.find((c) => OP_STACK.has(c));
  const header = /\b(?:block\s+)?header|\bstate\s*roots?\b|\bblock\s*hash/i.test(question);
  const closed = readable.find((c) => c !== "ethereum" && !OP_STACK.has(c));
  if (!l2 && closed && header && /\b(?:held|holds|copy)\b/i.test(question) && !/\bproof\b|\bmerkle\b/i.test(question)) {
    return uncompared(readable, `${LABEL[closed]}'s copy of Ethereum headers is not covered: this check reads the L1Block contract that Base and OP Mainnet have. Ask about Base or OP Mainnet.`, "unsupported_chain");
  }
  // A header or root the caller supplies, or one at a block of their choosing, is a different check: only the newest is held.
  const own = /\bproof\b|\bmerkle\b|\bpatricia\b|\bblock\s*#?\s*\d|0x[0-9a-f]{8,}/i.test(question);
  return l2 && readable.includes("ethereum") && !own && /\b(?:block\s+)?header|\bstate\s*roots?\b|\bblock\s*hash|\bL1\s+block\b/i.test(question) ? checkHeader(l2) : null;
}
