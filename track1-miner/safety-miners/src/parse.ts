/** An unsent transaction out of whatever a caller supplies: JSON, a serialised transaction, labelled fields, a function call, or plain words. */
import { encodeFunctionData, getAddress, isHex, parseAbi, parseAbiItem, parseTransaction, type AbiFunction, type Address, type Hex } from "viem";
import { tokenBySymbol, type Chain } from "./chains.js";
import { BadInput, MAX, Several, TooLong, addressesIn, ensNameIn, units } from "./text.js";

const V3 = parseAbi(["function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) payable returns (uint256)"]);
export interface Tx { from: Address | null; to: Address | null; data: Hex; value: bigint; notes: string[] }
/** Names that stand for an address ("alice.eth") are resolved by the caller first, so this stays pure. */

const isAddress = (x: unknown): x is string => typeof x === "string" && /^0x[0-9a-fA-F]{40}$/.test(x.trim());
const addr = (x: string): Address => getAddress(x.trim().toLowerCase());

/** The first balanced {...} or [...] in a text, parsed. Pure. */
export function jsonIn(text: string): any | null { return jsonAt(text)?.value ?? null; }
function jsonAt(text: string): { value: any; rest: string } | null {
  // Each start reads at most the whole text, so the number of starts tried is limited.
  for (let start = text.search(/[{[]/), tries = 0; start >= 0 && tries < 20; tries++) {
    let depth = 0, quoted = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; continue; }
      if (c === '"') quoted = true;
      else if (c === "{" || c === "[") depth++;
      else if ((c === "}" || c === "]") && --depth === 0) {
        try { const v = JSON.parse(text.slice(start, i + 1)); if (v && typeof v === "object") return { value: v, rest: text.slice(i + 1) }; } catch { /* not JSON from here */ }
        break;
      }
    }
    const next = text.slice(start + 1).search(/[{[]/);
    start = next < 0 ? -1 : start + 1 + next;
  }
  return null;
}

/** Hex and whole numbers are wei, as in every wallet's own JSON; a decimal point or a named coin means whole coins. */
function valueOf(v: unknown, notes: string[]): bigint {
  if (v === undefined || v === null || v === "" || v === "0x") return 0n;
  const s = String(typeof v === "number" ? v.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 18 }) : v).trim();
  const coin = s.match(/^([\d.,]+)\s*(eth|ether|bnb|pol|matic)$/i), gwei = s.match(/^([\d.,]+)\s*gwei$/i), wei = s.match(/^(\d+)\s*wei$/i);
  if (coin) return units(coin[1]!, 18);
  if (gwei) return units(gwei[1]!, 9);
  if (wei) return BigInt(wei[1]!);
  if (/^0x[0-9a-f]+$/i.test(s)) return BigInt(s);
  if (/^\d+$/.test(s)) { if (s !== "0" && s.length < 10) notes.push(`value ${s} was read as wei`); return BigInt(s); }
  return units(s, 18);
}

/** "approve(address,uint256)" with its arguments, encoded. Short forms use the common ERC-20 and ERC-721 signatures. */
const SHORT: Record<string, string> = {
  "transfer/2": "transfer(address,uint256)", "approve/2": "approve(address,uint256)", "transferFrom/3": "transferFrom(address,address,uint256)", "setApprovalForAll/2": "setApprovalForAll(address,bool)",
  "mint/2": "mint(address,uint256)", "withdraw/1": "withdraw(uint256)", "deposit/0": "deposit()", "claim/0": "claim()", "balanceOf/1": "balanceOf(address)", "increaseAllowance/2": "increaseAllowance(address,uint256)",
  "safeTransferFrom/3": "safeTransferFrom(address,address,uint256)", "transferOwnership/1": "transferOwnership(address)", "renounceOwnership/0": "renounceOwnership()", "burn/1": "burn(uint256)",
};
export function encodeCall(fn: string, args: unknown[]): Hex {
  const signature = fn.replace(/^function\s+/, "").includes("(") ? fn.replace(/^function\s+/, "").replace(/\)[\s\S]*$/, ")") : SHORT[`${fn}/${args.length}`];
  if (!signature) throw new BadInput(`the function "${fn.slice(0, 60)}" needs its argument types, for example transfer(address,uint256)`);
  let item: AbiFunction;
  try { item = parseAbiItem(`function ${signature}`) as AbiFunction; } catch { throw new BadInput(`"${signature.slice(0, 80)}" is not a function signature`); }
  if (item.inputs.length !== args.length) throw new BadInput(`${signature} takes ${item.inputs.length} arguments and ${args.length} were given`);
  const typed = args.map((v, i) => {
    const t = item.inputs[i]!.type, s = typeof v === "string" ? v.trim().replace(/^["']|["']$/g, "") : v;
    if (/^u?int\d*$/.test(t)) {
      if (/^(?:max|unlimited|infinite|type\(uint256\)\.max|2\*\*256\s*-\s*1|maxuint256|max_uint256)$/i.test(String(s))) return MAX;
      try { return BigInt(typeof s === "number" ? s.toLocaleString("en-US", { useGrouping: false }) : String(s).replace(/[,_]/g, "")); } catch { throw new BadInput(`"${String(s).slice(0, 40)}" is not a whole number for ${t}`); }
    }
    if (t === "bool") return s === true || /^(?:true|1)$/i.test(String(s));
    if (t === "address") { if (!isAddress(s)) throw new BadInput(`"${String(s).slice(0, 50)}" is not an address`); return addr(s); }
    return s;
  });
  try { return encodeFunctionData({ abi: [item], functionName: item.name, args: typed as any }); } catch (e) { throw new BadInput(`the arguments do not fit ${signature}: ${(e as Error).message.split("\n")[0]}`); }
}

/** A JSON transaction object, or a wallet's eth_sendTransaction request around one. */
const SEVERAL = "it holds more than one transaction; check them one at a time, so that none goes unread";
function fromJson(j: any, chain: Chain): Tx | null {
  if (Array.isArray(j) && j.length > 1 && typeof j[1] === "object") throw new Several(SEVERAL);
  if (Array.isArray(j?.params) && j.params.filter((x: unknown) => x && typeof x === "object").length > 1) throw new Several(SEVERAL);
  const outer = Array.isArray(j?.params) ? j.params[0] : j;
  if (Array.isArray(outer?.calls)) {
    if (outer.calls.length !== 1) throw new Several(SEVERAL);
    return fromJson({ from: outer.from, chainId: outer.chainId, ...outer.calls[0] }, chain);
  }
  const t = Array.isArray(j) ? j[0] : Array.isArray(j.params) && typeof j.params[0] === "object" ? j.params[0] : j.transaction && typeof j.transaction === "object" ? j.transaction : j.tx && typeof j.tx === "object" ? j.tx : j;
  if (!t || typeof t !== "object") return null;
  const notes: string[] = [], pick = (...keys: string[]): any => keys.map((k) => t[k]).find((v) => v !== undefined && v !== null && v !== "");
  const from = pick("from", "sender", "account", "signer"), to = pick("to", "target", "contract", "contractAddress", "contract_address");
  let data = pick("data", "input", "calldata", "callData", "call_data");
  const fn = pick("function", "functionName", "function_name", "method", "signature");
  if (!data && typeof fn === "string") {
    const inline = fn.match(/^(\w+)\(([^)]*0x[\s\S]*|[\d\s,."']*)\)$/), args = pick("args", "arguments", "params", "parameters");
    data = inline && !args ? encodeCall(inline[1]!, inline[2]!.trim() ? inline[2]!.split(",") : []) : encodeCall(fn, Array.isArray(args) ? args : args && typeof args === "object" ? Object.values(args) : []);
  }
  if (from === undefined && to === undefined && !data) return null;
  const id = pick("chainId", "chain_id", "chainID");
  if (id !== undefined && /^(?:0x[0-9a-f]+|\d+)$/i.test(String(id)) && Number(id) !== chain.id) throw new BadInput(`the transaction is for chain id ${Number(id)}, not ${chain.label} (${chain.id})`);
  if (from !== undefined && !isAddress(from)) throw new BadInput(`the sender "${String(from).slice(0, 50)}" is not an address`);
  if (to !== undefined && !isAddress(to)) throw new BadInput(`the target "${String(to).slice(0, 50)}" is not an address`);
  if (data && (!isHex(data) || data.length % 2)) throw new BadInput("the calldata is not whole hex bytes");
  return { from: from ? addr(from) : null, to: to ? addr(to) : null, data: data ?? "0x", value: valueOf(pick("value", "amount"), notes), notes };
}

const WORD = String.raw`\s*(?:address|wallet|account)?\s*(?:is|=|:|→|->)?\s*["'\x60]?`;
const A = "(0x[0-9a-fA-F]{40})(?![0-9a-fA-F])";
const labelled = (text: string, names: string): string | null => text.match(new RegExp(`\\b(?:${names})${WORD}${A}`, "i"))?.[1] ?? null;
/** Who a text says is sending: "from 0x…", or "0x… sends", "if 0x… sent". Pure. */
export const senderIn = (text: string): string | null => labelled(text, "from|sender|signer|owner|by|as|my wallet|wallet")
  ?? text.match(new RegExp(`${A}\\s+(?:(?:now|then|just|were|was|is|wants?|tries|tried|going|about|to)\\s+){0,3}(?:sen[dt]s?|sending|transfers?|transferred|transferring|pays?|paid|paying|moves?|moved|calls?|called|calling|approves?|approved|approving|swaps?|swapped|swapping)\\b`, "i"))?.[1] ?? null;
const AMOUNT = String.raw`(\d[\d,]*(?:\.\d+)?)`;

/** `build` lets a swap described in words be made into a call. Only the simulation asks for that: a signature must be judged on what is really being signed. */
export function parseTx(text: string, chain: Chain, build = false): Tx {
  const j = jsonAt(text);
  if (j) {
    const t = fromJson(j.value, chain);
    if (t) {
      // Anything after it that this reader would also take for a transaction means one of them would go unread.
      for (let next = jsonAt(j.rest), n = 0; next; next = jsonAt(next.rest), n++) {
        let second: Tx | null = null, unreadable = n >= 20;
        try { second = fromJson(next.value, chain); } catch { unreadable = true; }
        if (second || unreadable) throw new Several(SEVERAL);
      }
      return t;
    }
  }

  const raw = text.match(/(?<![0-9a-zA-Z])0x(?:0[1-4][c-f]|[ef])[0-9a-f]{50,}/i)?.[0];
  if (raw && raw.length % 2 === 0) {
    try {
      const t = parseTransaction(raw as Hex) as { to?: Address; data?: Hex; value?: bigint; chainId?: number };
      if (t.chainId && t.chainId !== chain.id) throw new BadInput(`the serialised transaction is for chain id ${t.chainId}, not ${chain.label}`);
      const from = labelled(text.replace(raw, " "), "from|sender|by|as");
      return { from: from ? addr(from) : null, to: t.to ? addr(t.to) : null, data: t.data ?? "0x", value: t.value ?? 0n, notes: [] };
    } catch (e) { if (e instanceof BadInput) throw e; /* long calldata, not a transaction */ }
  }

  // Calldata can be long; words are not. What follows reads words, with patterns that are slow on very long text.
  const hexData = text.match(/(?<![0-9a-zA-Z])0x[0-9a-fA-F]{64,}(?![0-9a-zA-Z])/)?.[0];
  const LONG = "the request is too long to be read whole in words; supply the unsigned transaction itself";
  if (text.length > 4_000) {
    const words = hexData ? text.replace(hexData, " ") : text;
    if (words.length > 4_000) throw new TooLong(LONG);
    text = `${words} data ${hexData}`;
  }
  const notes: string[] = [];
  const from = senderIn(text);
  let to = labelled(text, "to|target|contract|token|on|at|against|recipient|calls?|into");
  const data = text.match(/\b(?:call\s?data|data|input)\s*(?:is|=|:)?\s*["'`]?(0x(?:[0-9a-fA-F]{2})*)(?![0-9a-fA-F])/i)?.[1] ?? text.match(/(?<![0-9a-zA-Z])0x(?:[0-9a-fA-F]{8}(?:[0-9a-fA-F]{64})*)(?![0-9a-zA-Z])/)?.[0];
  const value = text.match(new RegExp(`\\b(?:value|sending|with|attach(?:ing)?|paying)\\s*(?:is|=|:|of)?\\s*${AMOUNT}\\s*(eth|ether|bnb|pol|matic|wei|gwei)?\\b`, "i"));
  const wei = value ? valueOf(value[2] ? `${value[1]} ${value[2]}` : value[1]!.includes(".") ? value[1] : value[1], notes) : 0n;
  const done = (target: string | null, d: Hex, v: bigint): Tx => ({ from: from && target && from.toLowerCase() === target.toLowerCase() && addressesIn(text).length > 1 ? null : from ? addr(from) : null, to: target ? addr(target) : null, data: d, value: v, notes });
  if (data && data.length > 2) return done(to, data as Hex, wei);

  const call = text.match(/\b([a-zA-Z_]\w*)\(([^()]*)\)/);
  if (call && call[2]!.trim() && call[2]!.split(",").every((t) => /^\s*(?:address|u?int\d{0,3}|bool|bytes\d{0,2}|string)(?:\[\])?(?:\s+\w{1,40})?\s*$/.test(t))) {
    const args = text.slice(call.index! + call[0].length).match(/^\s*(?:with|args?|arguments|values?|:|=|\s)*[([]?\s*((?:0x[0-9a-fA-F]{40}|\d[\d_]*|true|false|max|unlimited)(?:\s*(?:,|and|\s)\s*(?:0x[0-9a-fA-F]{40}|\d[\d_]*|true|false|max|unlimited))*)/i)?.[1];
    if (args) return done(to ?? null, encodeCall(call[0], args.split(/\s*(?:,|\band\b|\s)\s*/).filter(Boolean)), wei);
  } else if (call) {
    const parts = call[2]!.trim() ? call[2]!.split(",").map((s) => s.trim().replace(/^\w+\s*[:=]\s*/, "")) : [];
    const outside = text.replace(call[0], " ");
    to = labelled(outside, "to|target|contract|token|on|at|against|into") ?? addressesIn(outside).find((x) => x.toLowerCase() !== from?.toLowerCase()) ?? null;
    if (!to) { const sym = outside.match(/\bon\s+(?:the\s+)?\$?([A-Za-z]{2,8})\b/); const t = sym && tokenBySymbol(chain, sym[1]!); if (t) to = t.address; }
    return done(to, encodeCall(call[1]!, parts), wei);
  }

  if (text.length > 2_000) throw new TooLong(LONG);
  // "before I send it" speaks of the same transaction, when nothing but a question follows it.
  const acts = text.replace(/\b(?:before|if|when|once|after|should)\s+(?:i|we|you)\s+(?:\w+\s+)?(?:send|sending|swap|pay|transfer|move|approve|sign)\s+it\b/gi,
    (clause, at: number) => (/^\s*[.?!:]?\s*(?:(?:does|do|will|would|what|is|can|how)\b[^.\d]*\?\s*)?$/i.test(text.slice(at + clause.length)) ? " " : clause));
  if ((acts.match(new RegExp(`\\b(?:swap|send|transfer|pay|move|approv)\\w*\\s+(?:[a-z]+\\s+){0,2}(?:\\d|unlimited|infinite|max|all\\b|everything|it\\b)`, "gi")) ?? []).length > 1) throw new Several(SEVERAL);
  // Plain words: "approve unlimited USDC to 0x…", "send 1.5 ETH from 0x… to 0x…".
  const approve = text.match(new RegExp(`\\bapprov\\w*\\b[^.]*?\\b(unlimited|infinite|max(?:imum)?|${AMOUNT})\\s+(?:of\\s+)?(?:my\\s+)?\\$?([A-Za-z]{2,8})\\b`, "i"));
  const explicit = text.match(new RegExp(`\\b(?:send|transfer|pay|move)\\w*\\s+(?:of\\s+)?${AMOUNT}\\s+(?:of\\s+)?\\$?([A-Za-z]{2,8})\\b`, "i"));
  // "for my swap" at the end of a clause is a reason; any other "swap" beside a payment or an approval is a second action.
  if ((approve || explicit) && /\bswap/i.test(text.replace(/\bfor\s+(?:my|the|a|this)\s+(?:next\s+)?swap(?=\s*(?:[.,;!?)]|$))/gi, " "))) throw new Several(SEVERAL);
  const spender = labelled(text, "to|for|spender|by") ;
  if (approve) {
    const token = tokenBySymbol(chain, approve[3]!);
    if (!token) throw new BadInput(`${approve[3]} is not a token this service knows on ${chain.label}; give its contract address`);
    const who = spender && spender.toLowerCase() !== from?.toLowerCase() ? spender : addressesIn(text).find((x) => x.toLowerCase() !== from?.toLowerCase());
    if (!who) throw new BadInput("the approval names no spender address");
    return done(token.address, encodeCall("approve", [who, approve[2] ? String(units(approve[2], token.decimals)) : "max"]), 0n);
  }
  const swap = text.match(new RegExp(`\\bswap\\w*\\s+${AMOUNT}\\s+(?:of\\s+)?\\$?([A-Za-z]{2,8})\\s+(?:for|to|into)\\s+\\$?([A-Za-z]{2,8})\\b`, "i"));
  if (build && swap && from && chain.v3 && [chain.native, "ETHER"].includes(swap[2]!.toUpperCase())) {
    const out = tokenBySymbol(chain, swap[3]!), n = units(swap[1]!, 18);
    if (out) {
      if (addressesIn(text).some((x) => x.toLowerCase() !== from.toLowerCase() && x.toLowerCase() !== out.address.toLowerCase())) throw new BadInput("the swap names another address, whose part in it is not clear; supply the unsigned transaction itself");
      const fee = ["USDC", "USDT", "WBTC", "CBBTC"].includes(out.symbol) ? 500 : 3000;
      notes.push(`no calldata was given, so the swap was built here on Uniswap v3's ${fee / 10_000}% pool with no minimum output; an app may route it another way`);
      return { from: addr(from), to: chain.v3.router, data: encodeFunctionData({ abi: V3, functionName: "exactInputSingle", args: [{ tokenIn: chain.wrapped, tokenOut: out.address, fee, recipient: addr(from), amountIn: n, amountOutMinimum: 0n, sqrtPriceLimitX96: 0n }] }), value: n, notes };
    }
  }
  if (!explicit && /\bswap/i.test(text)) throw new BadInput("a swap described in words has no calldata to run; supply the unsigned transaction your wallet or app built (from, to, data, value)");
  const send = explicit ?? text.match(new RegExp(`\\b${AMOUNT}\\s+\\$?(ETH|BNB|POL|MATIC|USDC|USDT|DAI|WETH)\\b`, "i"));
  if (send) {
    const dest = labelled(text, "to|recipient|into") ?? addressesIn(text).find((x) => x.toLowerCase() !== from?.toLowerCase());
    if (!dest) throw new BadInput("the transfer names no destination address");
    const sym = send[2]!.toUpperCase();
    if (sym === chain.native || sym === "ETHER" || (sym === "MATIC" && chain.native === "POL")) return done(dest, "0x", units(send[1]!, 18));
    const token = tokenBySymbol(chain, sym);
    if (!token) throw new BadInput(`${sym} is not a token this service knows on ${chain.label}; give its contract address`);
    return done(token.address, encodeCall("transfer", [dest, String(units(send[1]!, token.decimals))]), 0n);
  }
  if (from && to && from.toLowerCase() !== to.toLowerCase() && wei > 0n) return done(to, "0x", wei);
  throw new BadInput(`no transaction could be read; supply from, to, data and value${ensNameIn(text) ? ", with addresses rather than names" : ""}, for example {"from":"0x…","to":"0x…","data":"0x…","value":"0x0"}`);
}
