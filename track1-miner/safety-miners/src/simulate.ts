/** TRANSACTION_SIMULATION: what an unsigned transaction would do if it ran now. It is executed on a public node and never sent. */
import { decodeAbiParameters, encodeFunctionData, getAddress, hexToString, parseAbi, type Address, type Hex } from "viem";
import { tokenByAddress, type Chain } from "./chains.js";
import { decodeCall, type Decoded } from "./decode.js";
import type { Tx } from "./parse.js";
import { Outage, Reverted, code, read, revertReason, rpc, simulate, type SimLog, type SimResult } from "./rpc.js";
import { BadInput, MAX, amount, brief, capital, list, same, unlimited } from "./text.js";

const T = {
  transfer: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", approval: "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925",
  all: "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31", single: "0xc3d58168c5ae7397731d063d5bbf3d657854427343f4c083240f7aacaa2d0f62",
  batch: "0x4a39dc06d4c0dbc64b70af90fd698a233a518aa5d07e595d983b8c0526c8f7fb",
};
const COIN = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
/** An address nobody has used, for calls whose caller was not given. */
export const NOBODY: Address = "0x5afe00000000000000000000000000000000c0de";

export interface Change { kind: "transfer" | "approval"; asset: string; token: Address | null; from: Address; to: Address; amount: string | null; raw: bigint | null; unlimited?: boolean }
export interface Meta { symbol: string; decimals: number }

/** A token's symbol and decimals. A symbol is text its author chose, so it is cut to plain short characters. */
export async function meta(chain: Chain, token: Address): Promise<Meta | null> {
  const known = tokenByAddress(chain, token);
  if (known) return known;
  const [s, d] = await Promise.all([read(chain, token, "0x95d89b41"), read(chain, token, "0x313ce567")]);
  if (!s && !d) return null;
  let symbol = "";
  try { symbol = s && s.length > 66 ? (decodeAbiParameters([{ type: "string" }], s)[0] as string) : s ? hexToString(s) : ""; } catch { /* unreadable */ }
  const decimals = d ? Number(BigInt(d)) : 0;
  return { symbol: symbol.replace(/[^\p{L}\p{N}$._+\- ]/gu, "").trim().slice(0, 16) || brief(token), decimals: decimals <= 36 ? decimals : 0 };
}

const addressOf = (topic: Hex | undefined): Address => getAddress(`0x${(topic ?? "0x").slice(-40).padStart(40, "0")}`);
const word = (data: Hex, i = 0): bigint => { const w = data.slice(2 + i * 64, 2 + (i + 1) * 64); return w ? BigInt(`0x${w}`) : 0n; };

/** Movements and approvals in a transaction's event logs. Pure, given the tokens' names. */
export function changesIn(logs: SimLog[], chain: Chain, metas: Map<string, Meta | null>): Change[] {
  const out: Change[] = [];
  for (const l of logs) {
    const [t, a, b, c] = l.topics, token = l.address.toLowerCase();
    // Polygon's coin contract repeats each native transfer as a log of its own.
    if (token === "0x0000000000000000000000000000000000001010") continue;
    if (token === COIN) { if (t === T.transfer) out.push({ kind: "transfer", asset: chain.native, token: null, from: addressOf(a), to: addressOf(b), amount: amount(word(l.data), 18), raw: word(l.data) }); continue; }
    const m = metas.get(token), asset = m?.symbol ?? brief(l.address), at = getAddress(l.address), dec = m?.decimals ?? 0;
    if (t === T.transfer && c === undefined && l.data.length >= 66) out.push({ kind: "transfer", asset, token: at, from: addressOf(a), to: addressOf(b), amount: amount(word(l.data), dec), raw: word(l.data) });
    else if (t === T.transfer && c) out.push({ kind: "transfer", asset: `${asset} NFT #${BigInt(c)}`, token: at, from: addressOf(a), to: addressOf(b), amount: "1", raw: null });
    else if (t === T.single) out.push({ kind: "transfer", asset: `${asset} item #${word(l.data)}`, token: at, from: addressOf(b), to: addressOf(c), amount: String(word(l.data, 1)), raw: null });
    else if (t === T.batch) out.push({ kind: "transfer", asset: `several ${asset} items`, token: at, from: addressOf(b), to: addressOf(c), amount: null, raw: null });
    else if (t === T.approval && c === undefined && l.data.length >= 66) { const n = word(l.data); out.push({ kind: "approval", asset, token: at, from: addressOf(a), to: addressOf(b), amount: unlimited(n) ? "unlimited" : amount(n, dec), raw: n, unlimited: unlimited(n) }); }
    else if (t === T.approval && c) out.push({ kind: "approval", asset: `${asset} NFT #${BigInt(c)}`, token: at, from: addressOf(a), to: addressOf(b), amount: "1", raw: null });
    else if (t === T.all) out.push({ kind: "approval", asset: `every ${asset} NFT`, token: at, from: addressOf(a), to: addressOf(b), amount: word(l.data) ? "all" : "none", raw: null, unlimited: word(l.data) === 1n });
  }
  return out;
}

const say = (c: Change): string => c.kind === "transfer"
  ? `${c.amount ? `${c.amount} ` : ""}${c.asset} moves from ${c.from} to ${c.to}`
  : c.amount === "0" || c.amount === "none" ? `${c.from} withdraws ${c.to}'s permission to spend ${c.asset}` : `${c.from} lets ${c.to} spend ${c.amount === "all" || c.asset.includes("#") ? "" : `${c.amount} `}${c.asset}`;

export interface Simulation {
  success: boolean | null; revert_reason: string | null; asset_changes: string[]; sender_net: string[]; changes: Change[]; gas_used: number | null; block: number;
  decoded: Decoded; from: Address; assumedSender: boolean; notes: string[]; net: Array<{ asset: string; raw: bigint; text: string }>; targetHasCode: boolean;
}

export async function simulateTx(tx: Tx, chain: Chain): Promise<Simulation> {
  if (!tx.to && tx.data === "0x") throw new BadInput("the transaction has no target address and no calldata");
  if (!tx.to && !/^0x60/.test(tx.data)) throw new BadInput("the calldata has no target; add the contract address it is sent to (to)");
  const from = tx.from ?? NOBODY, notes = [...tx.notes], call = { from, ...(tx.to ? { to: tx.to } : {}), data: tx.data, value: tx.value };
  const decoded = decodeCall(tx.to ?? NOBODY, tx.data);
  const [sim, targetCode, held, price] = await Promise.all([
    simulate(chain, [[call]], tx.from ? {} : { [NOBODY]: tx.value + 10n ** 18n }).catch((e) => { if (e instanceof Reverted) return e; throw e; }),
    tx.to ? code(chain, tx.to) : Promise.resolve("0x" as Hex), rpc<Hex>(chain.rpcs, "eth_getBalance", [from, "latest"]).then(BigInt), rpc<Hex>(chain.rpcs, "eth_gasPrice", []).then(BigInt, () => 0n),
  ]);
  const base = { decoded, from, assumedSender: !tx.from, notes, targetHasCode: targetCode !== "0x" };
  const short = tx.from && held < tx.value ? `the sender holds ${amount(held, 18)} ${chain.native} and the transaction sends ${amount(tx.value, 18)}` : null;
  if (sim instanceof Reverted || short) {
    const block = sim instanceof Reverted ? Number(await rpc<Hex>(chain.rpcs, "eth_blockNumber", [])) : sim.block;
    return { ...base, success: false, revert_reason: short ?? "insufficient funds for the value sent", asset_changes: [], sender_net: [], changes: [], net: [], gas_used: null, block };
  }
  const r = sim.results[0]![0]!;
  if (!r.ok) {
    const reason = revertReason(r.errorData, r.error);
    if (!tx.from) notes.push("no sender was given, so an unused address was tried; the real sender's balances and permissions may change the result");
    return { ...base, success: tx.from ? false : null, revert_reason: reason, asset_changes: [], sender_net: [], changes: [], net: [], gas_used: r.gasUsed, block: sim.block };
  }

  const tokens = [...new Set(r.logs.map((l) => l.address.toLowerCase()).filter((t) => t !== COIN && !t.endsWith("1010")))].slice(0, 12) as Address[];
  const metas = new Map<string, Meta | null>();
  await Promise.all(tokens.map(async (t) => { metas.set(t, await meta(chain, t).catch(() => null)); }));
  const changes = changesIn(r.logs, chain, metas);
  // A false token can log a transfer that never happened, and wrapped ether logs none when it is made. The sender's own balances settle both.
  const touched = [...new Set([...tokens.filter((t) => (metas.get(t)?.decimals ?? -1) >= 0), ...(tx.to ? [tx.to.toLowerCase() as Address] : [])])].filter((t) => t !== COIN);
  const net = await netOf(chain, call, touched, metas, tx).catch((e) => { if (e instanceof Outage) return null; throw e; });
  if (net === null) notes.push("the sender's balances could not be measured a second time, so the changes are those in the event logs only");
  const coinOut = changes.filter((c) => c.token === null && same(c.from, from)).reduce((s, c) => s + c.raw!, 0n), coinIn = changes.filter((c) => c.token === null && same(c.to, from)).reduce((s, c) => s + c.raw!, 0n);
  const all = [...(coinIn !== coinOut ? [{ asset: chain.native, raw: coinIn - coinOut, text: signed(coinIn - coinOut, 18, chain.native) }] : []), ...(net ?? [])];
  if (tx.from && price > 0n && held - tx.value < BigInt(r.gasUsed) * price) notes.push(`the sender holds ${amount(held, 18)} ${chain.native}, too little to also pay about ${amount(BigInt(r.gasUsed) * price, 18)} ${chain.native} of gas`);
  if (!tx.from) notes.push("no sender was given, so an unused address was used");
  if (tx.to && targetCode === "0x" && tx.data !== "0x") notes.push(`${tx.to} has no contract on ${chain.label}, so the calldata does nothing there`);
  return { ...base, success: true, revert_reason: null, asset_changes: changes.slice(0, 25).map(say), sender_net: all.map((n) => n.text), net: all, changes, gas_used: r.gasUsed, block: sim.block };
}

const signed = (n: bigint, decimals: number, asset: string): string => `${n > 0n ? "+" : ""}${amount(n, decimals)} ${asset}`;

/** Runs it again between two readings of the sender's token balances, all inside one simulation. */
async function netOf(chain: Chain, call: { from: Address; to?: Address; data: Hex; value: bigint }, tokens: Address[], metas: Map<string, Meta | null>, tx: Tx): Promise<Array<{ asset: string; raw: bigint; text: string }>> {
  if (!tokens.length) return [];
  const reads = tokens.map((to) => ({ from: NOBODY, to, data: encodeFunctionData({ abi: erc20, functionName: "balanceOf", args: [call.from] }) }));
  const { results } = await simulate(chain, [[...reads, call, ...reads]], tx.from ? {} : { [NOBODY]: tx.value + 10n ** 18n });
  const rows = results[0]!, n = tokens.length, value = (r: SimResult | undefined): bigint | null => (r?.ok && r.returnData.length === 66 ? BigInt(r.returnData) : null);
  const out: Array<{ asset: string; raw: bigint; text: string }> = [];
  for (let i = 0; i < n; i++) {
    const before = value(rows[i]), after = value(rows[n + 1 + i]);
    if (before === null || after === null || before === after) continue;
    const m = metas.get(tokens[i]!) ?? (await meta(chain, tokens[i]!).catch(() => null));
    out.push({ asset: m?.symbol ?? brief(tokens[i]!), raw: after - before, text: signed(after - before, m?.decimals ?? 0, m?.symbol ?? `units of ${tokens[i]}`) });
  }
  return out;
}

export function simulationAnswer(s: Simulation, chain: Chain): Record<string, unknown> {
  const approvals = s.changes.filter((c) => c.kind === "approval" && c.amount !== "0" && c.amount !== "none" && same(c.from, s.from));
  const out = s.net.filter((n) => n.raw < 0n).map((n) => n.text.slice(1)), got = s.net.filter((n) => n.raw > 0n).map((n) => n.text.slice(1));
  const moved = [out.length ? `${list(out)} would leave the sender` : "", got.length ? `${list(got)} would arrive` : "", approvals.length ? `${list(approvals.map((c) => `${c.to} could then spend ${c.amount === "all" || c.asset.includes("#") ? "" : `${c.amount} `}${c.asset}`))}` : ""].filter(Boolean);
  const others = s.changes.filter((c) => c.kind === "transfer" && !same(c.from, s.from) && !same(c.to, s.from)).length;
  const effect = moved.length ? capital(moved.join("; ")) : others ? `It moves assets between other addresses (${others} transfers), and nothing of the sender's` : "No balance or approval of the sender changes";
  const lead = s.success && s.assumedSender ? `No sender was given. From an unused address with enough ${chain.native} it succeeds on ${chain.label} now; the real sender's balance and permissions can change that.` : s.success ? `It would succeed on ${chain.label} if sent now.` : s.success === false ? `It would fail on ${chain.label} if sent now: ${s.revert_reason}.` : `It failed when tried from an unused address on ${chain.label}: ${s.revert_reason}. The real sender is needed for a firm answer.`;
  const detail = s.success ? `${effect}.` : "Nothing would move except the gas fee.";
  return {
    answer: `${lead} ${detail}`, success: s.success, revert_reason: s.revert_reason, asset_changes: s.asset_changes, summary: `${lead} ${detail}`,
    sender_net_changes: s.sender_net, sender: s.from, sender_assumed: s.assumedSender, function: s.decoded.name ?? s.decoded.selector, gas_used: s.gas_used, notes: s.notes,
    method: "eth_simulateV1 on the latest block; the sender's balances are read before and after inside the same run. State can change before a real transaction lands.", block: s.block,
  };
}
