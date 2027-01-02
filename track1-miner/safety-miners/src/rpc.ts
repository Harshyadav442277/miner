/** Read-only JSON-RPC with a fallback node, and eth_simulateV1. Nothing here can send a transaction: no key exists in this service. */
import { decodeAbiParameters, decodeErrorResult, parseAbi, type Address, type Hex } from "viem";
import type { Chain } from "./chains.js";

export class Outage extends Error {}
/** The node ran the call and the contract reverted: an answer, not an outage. */
export class Reverted extends Error { constructor(message: string, readonly data: Hex | null) { super(message); } }

interface Reply { result?: unknown; error?: { code?: number; message?: string; data?: unknown } }

/** Error texts that mean the call itself ran and failed. Everything else is the node's own trouble, and the next node is tried. */
const REVERT = /revert|execution failed|invalid opcode|out of gas|stack (?:under|over)flow|invalid jump|insufficient (?:funds|balance)/i;

async function post(url: string, method: string, params: unknown[], ms: number): Promise<Reply> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(ms), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const body = (await r.json()) as Reply;
  if (!body || typeof body !== "object" || (body.result === undefined && !body.error)) throw new Error(`HTTP ${r.status}`);
  return body;
}

export async function rpc<T>(urls: readonly string[], method: string, params: unknown[], ms = 4_000): Promise<T> {
  let last = "no node answered";
  for (const url of urls) {
    try {
      const { result, error } = await post(url, method, params, ms);
      if (!error) return result as T;
      last = error.message ?? "node error";
      if ((method === "eth_simulateV1" ? /insufficient (?:funds|balance)/i.test(last) : method === "eth_call" && (error.code === 3 || REVERT.test(last)))) {
        const data = typeof error.data === "string" ? error.data : (error.data as { data?: unknown } | undefined)?.data;
        throw new Reverted(last, typeof data === "string" && data.startsWith("0x") ? (data as Hex) : null);
      }
    } catch (e) {
      if (e instanceof Reverted) throw e;
      last = (e as Error).message;
    }
  }
  throw new Outage(`${method}: ${last}`);
}

/** An eth_call's return data; null when it reverted or returned nothing. An outage is thrown, so it is never read as "no". */
export async function read(chain: Chain, to: Address, data: Hex, from?: Address): Promise<Hex | null> {
  try {
    const out = await rpc<Hex>(chain.rpcs, "eth_call", [{ to, data, ...(from ? { from } : {}) }, "latest"]);
    return out && out !== "0x" ? out : null;
  } catch (e) {
    if (e instanceof Reverted) return null;
    throw e;
  }
}
export const code = async (chain: Chain, address: Address): Promise<Hex> => (await rpc<Hex | null>(chain.rpcs, "eth_getCode", [address, "latest"])) ?? "0x";
export const slot = (chain: Chain, address: Address, at: Hex): Promise<Hex> => rpc<Hex>(chain.rpcs, "eth_getStorageAt", [address, at, "latest"]);
export const blockNumber = async (chain: Chain): Promise<number> => Number(await rpc<Hex>(chain.rpcs, "eth_blockNumber", []));

/** An address in the last 20 bytes of a word; null for zero, and for a word that is not an address. Pure. */
export function addressIn(word: Hex | null): Address | null {
  if (!word || word.length !== 66 || !/^0x0{24}/.test(word) || /^0x0{64}$/.test(word)) return null;
  return `0x${word.slice(26)}` as Address;
}

export interface SimCall { from: Address; to?: Address; data?: Hex; value?: bigint; gas?: bigint }
export interface SimLog { address: Address; topics: Hex[]; data: Hex }
export interface SimResult { ok: boolean; returnData: Hex; gasUsed: number; logs: SimLog[]; error: string | null; errorData: Hex | null }
const hex = (n: bigint): Hex => `0x${n.toString(16)}`;

/**
 * Runs calls in order on top of the latest block, one list per simulated block, and keeps the state between them.
 * Ether movements come back as Transfer logs from 0xeeee…eeee. `funds` gives an account a balance for the run only.
 */
export async function simulate(chain: Chain, blocks: SimCall[][], funds: Record<Address, bigint> = {}): Promise<{ block: number; results: SimResult[][] }> {
  const overrides = Object.fromEntries(Object.entries(funds).map(([k, v]) => [k, { balance: hex(v) }]));
  const blockStateCalls = blocks.map((calls, i) => ({
    ...(i === 0 && Object.keys(funds).length ? { stateOverrides: overrides } : {}),
    calls: calls.map((c) => ({ from: c.from, ...(c.to ? { to: c.to } : {}), ...(c.data ? { input: c.data } : {}), ...(c.value ? { value: hex(c.value) } : {}), ...(c.gas ? { gas: hex(c.gas) } : {}) })),
  }));
  type Raw = { number: Hex; calls: Array<{ status: Hex; returnData: Hex; gasUsed: Hex; logs?: SimLog[]; error?: { message?: string; data?: Hex } }> };
  const out = await rpc<Raw[]>(chain.rpcs, "eth_simulateV1", [{ blockStateCalls, traceTransfers: true, validation: false }, "latest"], 7_000);
  if (!Array.isArray(out) || out.length !== blocks.length) throw new Outage("eth_simulateV1: unexpected reply");
  return {
    block: Number(out[0]!.number) - 1,
    results: out.map((b) => b.calls.map((c) => ({
      ok: c.status === "0x1", returnData: c.returnData ?? "0x", gasUsed: Number(c.gasUsed ?? 0), logs: c.logs ?? [],
      error: c.status === "0x1" ? null : c.error?.message ?? "reverted", errorData: c.error?.data && c.error.data !== "0x" ? c.error.data : c.returnData && c.returnData !== "0x" ? c.returnData : null,
    }))),
  };
}

const PANIC: Record<string, string> = { "1": "a failed assertion", "17": "an arithmetic overflow or underflow", "18": "a division by zero", "33": "an invalid enum value", "50": "an array index out of range", "65": "too much memory" };
/** Custom errors common enough to be worth naming. Any other is given by its selector, never guessed. */
const ERRORS = parseAbi([
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)", "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InvalidReceiver(address receiver)", "error ERC20InvalidSender(address sender)", "error ERC721NonexistentToken(uint256 tokenId)",
  "error ERC721InsufficientApproval(address operator, uint256 tokenId)", "error ERC721IncorrectOwner(address sender, uint256 tokenId, address owner)",
  "error OwnableUnauthorizedAccount(address account)", "error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)", "error EnforcedPause()",
  "error InsufficientAllowance(uint256 amount)", "error AllowanceExpired(uint256 deadline)", "error TransferFailed()", "error TransferFromFailed()",
  "error SafeERC20FailedOperation(address token)", "error AddressInsufficientBalance(address account)", "error FailedInnerCall()", "error InvalidNonce()", "error SignatureExpired(uint256 deadline)",
]);

/** What a revert says, in words. Pure. */
export function revertReason(data: Hex | null, message: string | null): string {
  if (data && data.length >= 10) {
    const sel = data.slice(0, 10), body = `0x${data.slice(10)}` as Hex;
    try {
      if (sel === "0x08c379a0") return (decodeAbiParameters([{ type: "string" }], body)[0] as string).slice(0, 200) || "reverted with an empty message";
      if (sel === "0x4e487b71") { const n = String(decodeAbiParameters([{ type: "uint256" }], body)[0]); return `Panic(${n}): ${PANIC[n] ?? "an internal error"}`; }
      const e = decodeErrorResult({ abi: ERRORS, data });
      return `${e.errorName}(${((e.args as readonly unknown[] | undefined) ?? []).map(String).join(", ")})`;
    } catch { /* an error not listed above */ }
    return `custom error ${sel} (its name is not published on chain)`;
  }
  const m = (message ?? "").replace(/^(?:err: )?/, "").trim();
  return !m || /^execution reverted:?$/i.test(m) || m === "reverted" ? "reverted without giving a reason" : m.replace(/^execution reverted:\s*/i, "").slice(0, 200);
}
