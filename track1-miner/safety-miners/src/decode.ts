/** Calldata in words: what function is called, and which powers over the sender's assets it hands out. */
import { decodeFunctionData, parseAbi, toFunctionSelector, type Address, type Hex } from "viem";
import { CHAINS } from "./chains.js";
import { MAX, unlimited } from "./text.js";

export const CALLS = parseAbi([
  "function transfer(address to, uint256 amount)", "function transferFrom(address from, address to, uint256 amount)",
  "function approve(address spender, uint256 amount)", "function increaseAllowance(address spender, uint256 addedValue)", "function decreaseAllowance(address spender, uint256 subtractedValue)",
  "function setApprovalForAll(address operator, bool approved)", "function safeTransferFrom(address from, address to, uint256 tokenId)",
  "function safeTransferFrom(address from, address to, uint256 tokenId, bytes data)", "function safeTransferFrom(address from, address to, uint256 id, uint256 amount, bytes data)",
  "function safeBatchTransferFrom(address from, address to, uint256[] ids, uint256[] amounts, bytes data)",
  "function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)",
  "function permit(address holder, address spender, uint256 nonce, uint256 expiry, bool allowed, uint8 v, bytes32 r, bytes32 s)",
  "function approve(address token, address spender, uint160 amount, uint48 expiration)",
  "function transferOwnership(address newOwner)", "function renounceOwnership()", "function upgradeTo(address newImplementation)", "function upgradeToAndCall(address newImplementation, bytes data)",
  "function deposit()", "function withdraw(uint256 amount)", "function mint(address to, uint256 amount)", "function burn(uint256 amount)",
  "function multicall(bytes[] data)", "function multicall(uint256 deadline, bytes[] data)", "function aggregate3((address target, bool allowFailure, bytes callData)[] calls)",
  "function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures)",
  "function execute(bytes commands, bytes[] inputs, uint256 deadline)", "function addOwnerWithThreshold(address owner, uint256 threshold)", "function enableModule(address module)",
  "function swapExactETHForTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline)", "function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
  "function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params)",
]);

/** Names drainer contracts give a function that only takes the caller's coins. By name alone it proves nothing. */
const BAIT = new Map(["claim()", "claimReward()", "claimRewards()", "securityUpdate()", "SecurityUpdate()", "connect()", "networkMerge()", "airdrop()", "claimAirdrop()"].map((f) => [toFunctionSelector(f), f.slice(0, -2)]));
export const isBait = (selector: string | null): boolean => !!selector && BAIT.has(selector as Hex);

export type Grant = { type: "allowance" | "all NFTs" | "ownership" | "upgrade" | "module"; to: Address; token: Address; amount: bigint | null; unlimited: boolean };
export interface Decoded { name: string | null; selector: Hex | null; args: readonly unknown[]; grants: Grant[]; transfers: Array<{ /** null for the network's own coin */ token: Address | null; from: Address | null; to: Address; amount: bigint }>; inner: Decoded[]; target: Address;
  /** False when the function was named but what it does to the sender is not read here; true is never assumed. */
  understood: boolean;
  /** Some of the calls packed inside were not read. */
  truncated: boolean;
  /** A Safe is told to run another contract's code as itself. */
  delegated: Address | null }

/** deposit() means "wrap my coins" only on a wrapped coin's own contract; anywhere else the name proves nothing. */
const WRAPPED = new Set(Object.values(CHAINS).map((c) => c.wrapped.toLowerCase()));
/** Functions whose whole effect on the sender is in `grants` and `transfers`, or that only pack other calls. */
const UNDERSTOOD = new Set(["transfer", "transferFrom", "approve", "increaseAllowance", "decreaseAllowance", "setApprovalForAll", "safeTransferFrom", "safeBatchTransferFrom", "permit", "transferOwnership", "upgradeTo", "addOwnerWithThreshold",
  "enableModule", "multicall", "aggregate3", "execTransaction"]);

/** Reads calldata, and the calls packed inside it, up to five levels deep and 200 calls in all. An unknown function keeps its selector and no name. Pure. */
export function decodeCall(target: Address, data: Hex, depth = 0, budget = { left: 200 }): Decoded {
  const out: Decoded = { name: null, selector: data.length >= 10 ? (data.slice(0, 10).toLowerCase() as Hex) : null, args: [], grants: [], transfers: [], inner: [], target, understood: false, truncated: false, delegated: null };
  if (!out.selector) { out.understood = data === "0x"; return out; }
  let d: { functionName: string; args?: readonly unknown[] };
  try { d = decodeFunctionData({ abi: CALLS, data }); } catch {
    out.name = BAIT.get(out.selector) ?? null;
    return out;
  }
  out.name = d.functionName;
  out.args = d.args ?? [];
  const x = out.args as any[];
  const grant = (type: Grant["type"], to: Address, token: Address, n: bigint | null): void => { out.grants.push({ type, to, token, amount: n, unlimited: n === null || unlimited(n) }); };
  if (d.functionName === "approve" && x.length === 4) grant("allowance", x[1], x[0], x[2]);
  else if (d.functionName === "approve" || d.functionName === "increaseAllowance") grant("allowance", x[0], target, x[1]);
  else if (d.functionName === "permit") grant("allowance", x[1], target, x.length === 7 ? x[2] : x[4] ? MAX : 0n);
  else if (d.functionName === "setApprovalForAll" && x[1]) grant("all NFTs", x[0], target, null);
  else if (d.functionName === "transferOwnership" || d.functionName === "addOwnerWithThreshold") grant("ownership", x[0], target, null);
  else if (d.functionName.startsWith("upgradeTo")) grant("upgrade", x[0], target, null);
  else if (d.functionName === "enableModule") grant("module", x[0], target, null);
  else if (d.functionName === "transfer") out.transfers.push({ token: target, from: null, to: x[0], amount: x[1] });
  else if (d.functionName === "transferFrom") out.transfers.push({ token: target, from: x[0], to: x[1], amount: x[2] });
  else if (d.functionName === "safeTransferFrom") out.transfers.push({ token: target, from: x[0], to: x[1], amount: 1n });
  else if (d.functionName === "safeBatchTransferFrom") out.transfers.push({ token: target, from: x[0], to: x[1], amount: BigInt((x[2] as unknown[]).length) });
  else if (/^swapExact/.test(d.functionName)) { const to = x.at(-2) as Address, path = x.at(-3) as Address[]; out.transfers.push({ token: path.at(-1) ?? target, from: null, to, amount: 0n }); }
  else if (d.functionName === "exactInputSingle") out.transfers.push({ token: x[0].tokenOut, from: null, to: x[0].recipient, amount: 0n });
  out.understood = UNDERSTOOD.has(d.functionName) || (d.functionName === "deposit" && WRAPPED.has(target.toLowerCase()));
  if (d.functionName === "execTransaction") {
    if (x[1] > 0n) out.transfers.push({ token: null, from: target, to: x[0], amount: x[1] });
    if (Number(x[3]) !== 0) out.delegated = x[0];
  }
  const packed: Array<[Address, Hex]> = d.functionName === "multicall" ? (x.at(-1) as Hex[]).map((h) => [target, h]) : d.functionName === "aggregate3" ? (x[0] as Array<{ target: Address; callData: Hex }>).map((c) => [c.target, c.callData]) : d.functionName === "execTransaction" ? [[x[0], x[2]]] : [];
  for (const [to, h] of packed) {
    if (depth >= 5 || budget.left-- <= 0) { out.truncated = true; break; }
    const i = decodeCall(to, h, depth + 1, budget);
    out.inner.push(i); out.grants.push(...i.grants); out.transfers.push(...i.transfers);
    out.understood &&= i.understood; out.truncated ||= i.truncated; out.delegated ??= i.delegated;
  }
  return out;
}

/** Every 4-byte value a contract's code pushes: a superset of the functions it answers to. Pure. */
export function selectorsIn(bytecode: Hex): Set<string> {
  const bytes = bytecode.slice(2), found = new Set<string>();
  for (let i = 0; i < bytes.length; i += 2) {
    const op = parseInt(bytes.slice(i, i + 2), 16);
    if (op === 0x63) found.add(`0x${bytes.slice(i + 2, i + 10)}`);
    // A selector starting with zero bytes is pushed as three.
    if (op === 0x62) found.add(`0x00${bytes.slice(i + 2, i + 8)}`);
    if (op >= 0x60 && op <= 0x7f) i += (op - 0x5f) * 2;
  }
  return found;
}
