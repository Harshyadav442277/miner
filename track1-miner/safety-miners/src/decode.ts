/** Calldata in words: what function is called, and which powers over the sender's assets it hands out. */
import { decodeFunctionData, parseAbi, toFunctionSelector, type Address, type Hex } from "viem";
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
export interface Decoded { name: string | null; selector: Hex | null; args: readonly unknown[]; grants: Grant[]; transfers: Array<{ token: Address; from: Address | null; to: Address; amount: bigint }>; inner: Decoded[]; target: Address }

/** Reads calldata, and the calls packed inside it, up to three levels deep. An unknown function keeps its selector and no name. Pure. */
export function decodeCall(target: Address, data: Hex, depth = 0): Decoded {
  const out: Decoded = { name: null, selector: data.length >= 10 ? (data.slice(0, 10).toLowerCase() as Hex) : null, args: [], grants: [], transfers: [], inner: [], target };
  if (!out.selector) return out;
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
  if (depth < 3) {
    if (d.functionName === "multicall") out.inner = (x.at(-1) as Hex[]).slice(0, 20).map((h) => decodeCall(target, h, depth + 1));
    else if (d.functionName === "aggregate3") out.inner = (x[0] as Array<{ target: Address; callData: Hex }>).slice(0, 20).map((c) => decodeCall(c.target, c.callData, depth + 1));
    else if (d.functionName === "execTransaction") out.inner = [decodeCall(x[0], x[2], depth + 1)];
    for (const i of out.inner) { out.grants.push(...i.grants); out.transfers.push(...i.transfers); }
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
