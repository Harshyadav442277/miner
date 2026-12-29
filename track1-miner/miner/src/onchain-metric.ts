/**
 * ONCHAIN_METRIC_VERIFY — one named value read from chain nodes at a stated block height or at "latest".
 *
 * The intent's row (GET /engine/v1/intents, read 2026-11-07) asks for "a specific value read from a
 * blockchain node at a stated block height or 'latest': an event log field, gas consumed, a contract view
 * or storage value, a contract-held token balance". The block anchor is the point of the intent, so every
 * answer names the block it was read at, and "latest" is pinned a few blocks behind the head so two
 * providers read the same block.
 *
 * Five reads, picked from the question:
 *   - a transaction hash: its receipt (gas used, status, fee) and every ERC-20/721 Transfer log it carries;
 *   - "storage slot N" of a contract: eth_getStorageAt;
 *   - "total supply" of a token contract: totalSupply() at the block;
 *   - "balance" of an address: a token's balanceOf() when a token is named, else the native balance;
 *   - otherwise, with a block named: the block's gas used, gas limit, base fee and transaction count.
 *
 * Old state needs an archive node. On 2026-11-07 publicnode refused archive reads without a token and
 * flashbots answered "state at block … is pruned"; drpc and merkle answered. So every RPC of the chain is
 * asked and the first two that answer are kept; one answer is stated as one source, and none is an
 * "unknown", never a zero.
 */
import { dayBlock } from "./date-block";
import { chainLabel, contractAddress, resolveChain, tokenSymbol } from "./holders";
import { knownToken } from "./known-tokens";
import { abiString, readable, units } from "./token-supply";
import { countedToken, namesRead, unreadOfReceipt, unreadWords } from "./onchain-asked";
import { BLOCKSCOUT, blockscoutReceipt } from "./blockscout-receipt";
import { pastRpcs } from "./archive-rpcs";
import { ensName, resolveEns, RPCS } from "./wallet";

const TIMEOUT_MS = Number(process.env.ONCHAIN_METRIC_TIMEOUT_MS ?? 3_000);
const SECOND_MS = Number(process.env.ONCHAIN_METRIC_SECOND_MS ?? 700);
const LAG: Record<string, number> = { ethereum: 1, base: 5, optimism: 5, polygon: 5, arbitrum: 40, bsc: 5 };
const NATIVE: Record<string, string> = { ethereum: "ETH", base: "ETH", arbitrum: "ETH", optimism: "ETH", polygon: "POL", bsc: "BNB" };
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const SEL = { totalSupply: "0x18160ddd", decimals: "0x313ce567", symbol: "0x95d89b41", balanceOf: "0x70a08231" };

export type MetricKind = "tx_receipt" | "storage" | "total_supply" | "token_balance" | "native_balance" | "tx_count" | "block";

export interface TransferLog { token: string; symbol: string | null; from: string; to: string; amount: string | null; amount_raw: string | null; token_id: string | null; log_index: number }

export interface OnchainMetricResult {
  chain: string | null;
  metric: MetricKind | null;
  block_number: number | null;
  block_hash?: string;
  requested_log_index?: number;
  block_anchor: "stated" | "latest" | null;
  value: string | null;
  value_raw: string | null;
  unit: string | null;
  providers: Array<{ provider: string; value_raw: string | null }>;
  providers_agree: boolean | null;
  verdict: "verified" | "providers_disagree" | "not_found" | "insufficient_input" | "unknown";
  confidence: number;
  reason: string;
  source: string;
  tx_hash?: string;
  tx_status?: "success" | "reverted" | null;
  gas_used?: string | null;
  fee?: string | null;
  transfers?: TransferLog[];
  address?: string;
  token_address?: string;
  tx_count?: number;
  balance_wei?: string | null;
  error?: string;
}

interface Reply { result: unknown; error: string | null }

async function rpc(url: string, method: string, params: unknown[]): Promise<Reply> {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) return { result: null, error: `HTTP ${r.status}` };
    const body = await r.json() as { result?: unknown; error?: { message?: string } };
    return body.error ? { result: null, error: String(body.error.message ?? "error") } : { result: body.result ?? null, error: null };
  } catch (e) {
    return { result: null, error: e instanceof Error ? e.name : "error" };
  }
}

const host = (u: string): string => new URL(u).host;
const hex = (n: number): string => `0x${n.toString(16)}`;
const big = (v: unknown): bigint | null => (typeof v === "string" && /^0x[\da-f]*$/i.test(v) ? BigInt(v === "0x" ? 0 : v) : null);
const topicAddress = (t: string): string => `0x${t.slice(-40)}`;

/** The block a question names, "latest", or null when it names none. Pure. */
export function statedBlock(question: string, param = ""): number | "latest" | null {
  const p = String(param ?? "").trim().toLowerCase();
  if (p === "latest") return "latest";
  if (/^\d[\d,_]*$/.test(p)) return Number(p.replace(/[,_]/g, ""));
  // Hex is the RPC's own block format: 0x1406f40 read latest and answered 5.8 ETH for 1,146.64 (2026-12-03 audit).
  if (/^0x[\da-f]{1,12}$/.test(p)) return parseInt(p, 16);
  const m = String(question).match(/\b(?:block(?:\s+(?:height|number))?|height)\s*(?:#|no\.?\s*)?(\d[\d,_]{0,14})\b/i);
  if (m) return Number(m[1]!.replace(/[,_]/g, ""));
  return /\blatest\b|\bcurrent(?:ly)?\b|\bright now\b|\bnow\b/i.test(question) ? "latest" : null;
}

/** What the question asks to read. Pure. */
export function metricKind(question: string, hasTx: boolean, addresses: string[], symbol: string | null): MetricKind | null {
  if (hasTx) return "tx_receipt";
  if (/\bstorage\s+slot\b|\bslot\s+(?:0x[\da-f]+|\d+)\b/i.test(question) && addresses.length) return "storage";
  // "Outstanding supply" of WBTC was answered with the contract's ETH balance, 0 (routed request, 2026-12-09 feed).
  if (/\b(?:total|outstanding|circulating|token)\s*supply\b|\btotalSupply\b/i.test(question) && (addresses.length || symbol)) return "total_supply";
  // An address's nonce, asked in words: with one address and "block" in the question it read the block instead.
  if (addresses.length === 1 && /\bnonce\b|\b(?:transaction|tx)\s+count\b|\b(?:transactions|txs)\b[^.?]{0,80}\bsent\b|\bsent\b[^.?]{0,20}\b(?:transactions|txs)\b/i.test(question)) return "tx_count";
  if (/\bbalance|\bhold(?:s|ing)?\b|\bheld\b|\bown(?:s|ed)?\b/i.test(question) && addresses.length) {
    return addresses.length > 1 || symbol ? "token_balance" : "native_balance";
  }
  if (/\bblock\b|\bheight\b/i.test(question)) return "block";
  return null;
}

type BlockField = "gas_used" | "gas_limit" | "base_fee" | "tx_count";
const BLOCK_UNIT: Record<BlockField, string> = { gas_used: "gas", gas_limit: "gas", base_fee: "gwei", tx_count: "transactions" };

const READABLE = "a transaction's gas used, status, fee and Transfer logs, a contract's storage slot, a token's total supply, an address's balance or transaction count, or a block's gas used, gas limit, base fee and transaction count";

/**
 * What a request asks for that is not read here, or null. The `metric` parameter has to be one of the reads; the question is
 * checked where nothing in it names one, since the block or address in it alone would then pick a figure nobody asked for. Pure.
 */
export function unsupportedMetric(question: string, metricParam: string, kind: MetricKind | null, known: string[] = []): string | null {
  const m = String(metricParam ?? "").trim();
  if (m && !/^(?:tx_count|balance|total_supply|gas_used|gas_limit|base_fee|block_tx_count)$/.test(metricAlias(m))) {
    if (!namesRead(m) || unreadWords(m, known)) return m.slice(0, 80);
  }
  // "How many addresses hold the token" was answered with the contract's coin balance, "hold" reading as a balance.
  const holders = !m && /\b(?:how many|number of|count of)\s+(?:unique\s+|distinct\s+)?(?:addresses|wallets|accounts|holders)\b|\bholder\s+count\b/i.exec(question)?.[0];
  if (holders) return holders;
  if (m || kind === "storage" || kind === "total_supply" || kind === "token_balance") return null;
  if (kind === "tx_receipt") return namesRead(question) ? null : unreadOfReceipt(question);
  // "Gas price", "gas fees paid" and "blob gas" are other figures than the gas a block used.
  const other = kind === "block" ? /\b(?:gas\s+(?:price|fees?|cost)s?|blob\s+gas|priority\s+fees?)\b/i.exec(question)?.[0] : undefined;
  if (other) return other;
  return namesRead(question) || /\bbalance|\bhold(?:s|ing)?\b|\bheld\b|\bown(?:s|ed)?\b|\bgas\b|\bfee\b|\b(?:transactions|txs)\b|\bcirculating\b/i.test(question) ? null : unreadWords(question, known);
}

/**
 * Which of a block's figures the question asks for; gas used when it names none. The value field held gas used
 * whatever was asked, so "the gas limit of block 20000000" said 30,000,000 in the prose and 11089692 in `value_raw`
 * (Codex audit, 2026-11-22). Pure.
 */
export function blockField(question: string): BlockField {
  if (/\bgas\s*limit\b|\bgasLimit\b/i.test(question)) return "gas_limit";
  if (/\bbase\s*fee\b|\bbaseFee(?:PerGas)?\b/i.test(question)) return "base_fee";
  if (/\bgas\s*used\b|\bgasUsed\b|\bgas\b/i.test(question)) return "gas_used";
  if (/\b(?:how many|number of|count of)\s+(?:transactions|txs?)\b|\btransaction count\b/i.test(question)) return "tx_count";
  return "gas_used";
}

/** The asked figure first, with the block and what confirms it; the block's other figures after. Pure. */
function blockSentence(field: BlockField, block: number, where: string, hash: string | undefined, when: string | null,
  used: bigint, limit: bigint, pct: number, fee: bigint | null, txs: number, agree: boolean | null): string {
  const n = (v: bigint | number): string => v.toLocaleString("en-US");
  const figures: Record<BlockField, string> = {
    gas_used: `used ${n(used)} gas of a ${n(limit)} limit (${pct}%)`,
    gas_limit: `had a gas limit of ${n(limit)} (${n(used)} used, ${pct}%)`,
    base_fee: fee === null ? "has no base fee: blocks before the London upgrade carry none" : `had a base fee of ${units(fee, 9)} gwei`,
    tx_count: `held ${n(txs)} transactions`,
  };
  const rest = (["gas_used", "base_fee", "tx_count"] as const).filter((f) => f !== field && !(f === "gas_used" && field === "gas_limit") && !(f === "base_fee" && fee === null)).map((f) => figures[f]);
  return `Block ${n(block)} on ${where} ${figures[field]}${when ? ` (mined ${when})` : ""}. It ${rest.join(" and ")}. ` +
    (agree && hash ? `Both providers return the same block hash, ${hash}.` : "No independent block hash confirmation.");
}

function blank(verdict: OnchainMetricResult["verdict"], reason: string, extra: Partial<OnchainMetricResult> = {}): OnchainMetricResult {
  return { chain: null, metric: null, block_number: null, block_anchor: null, value: null, value_raw: null, unit: null,
    providers: [], providers_agree: null, verdict, confidence: 0, reason, source: "JSON-RPC on public chain nodes", ...extra };
}

/**
 * Ask every RPC of the chain at once and settle on the first `n` answers, as they arrive. Waiting for
 * all of them put the slowest provider's timeout on every answer (6.3 s for one receipt, 2026-11-07).
 */
function readTwo(urls: string[], method: string, params: unknown[], n = 2): Promise<Array<{ provider: string; result: unknown }>> {
  // A null result (no such receipt or block) counts only when no provider has a real one: a pruned node
  // can answer null for an old transaction that an archive node holds.
  return new Promise((done) => {
    const got: Array<{ provider: string; result: unknown }> = [];
    const empty: Array<{ provider: string; result: unknown }> = [];
    let left = urls.length, over = false, timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (): void => {
      if (over) return;
      over = true;
      if (timer) clearTimeout(timer);
      done(got.length ? got.slice() : empty.slice(0, n));
    };
    if (!left) finish();
    for (const u of urls) {
      void rpc(u, method, params).then((r) => {
        if (over) return;
        if (r.error === null && got.length < n) (r.result === null ? empty : got).push({ provider: host(u), result: r.result });
        // Once one real answer is in, a second source gets SECOND_MS more, not the full timeout: on old
        // blocks only the archive providers answer, and the rest would hold every answer for 3 s.
        if (got.length === 1 && n > 1 && !timer) timer = setTimeout(finish, SECOND_MS);
        left -= 1;
        if (got.length >= n || left === 0) finish();
      });
    }
  });
}

async function tokenMeta(urls: string[], token: string): Promise<{ decimals: number | null; symbol: string | null }> {
  const [d, s] = await Promise.all([SEL.decimals, SEL.symbol].map((data) => readTwo(urls, "eth_call", [{ to: token, data }, "latest"], 1)));
  const dRaw = d![0]?.result, sRaw = s![0]?.result;
  const dec = big(dRaw);
  return { decimals: dec !== null && dec <= 77n && String(dRaw).length === 66 ? Number(dec) : null, symbol: abiString(typeof sRaw === "string" ? sRaw : null) };
}

/** The holder and token in a balance question: the address next to "token" is the token. Pure. */
export function holderAndToken(question: string, addresses: string[]): { holder: string; token: string | null } {
  if (addresses.length < 2) return { holder: addresses[0]!, token: null };
  const [a, b] = addresses as [string, string];
  const marked = (x: string): boolean => new RegExp(`(?:token|erc-?20|contract of)\\s+(?:contract\\s+)?${x}|${x}\\s+(?:token|erc-?20)`, "i").test(question);
  return marked(a) && !marked(b) ? { holder: b, token: a } : { holder: a, token: b };
}

/**
 * ONCHAIN_METRIC_VERIFY's request is structured: `address`, `block`, `chain` and `metric` (balance or tx_count,
 * default balance), with no question text. The words-only reading of `metricKind` found no metric in that and
 * answered "No readable on-chain value was named"; the intent scored 0 in epoch 8 (2026-11-18) after 0.995 on Nov 16.
 * One address with `metric` balance, or with no metric and no other cue, is its native balance. `metric=tx_count`
 * is the address's nonce: four such requests on 2026-11-20 were refused as "no readable value". A stated metric wins
 * over a block cue in the words, which would otherwise answer the block's gas. Pure.
 */
export function structuredKind(kind: MetricKind | null, metricParam: string, addresses: string[], hasTx: boolean): MetricKind | null {
  const m = metricAlias(metricParam);
  const one = !hasTx && addresses.length === 1;
  if (one && m === "tx_count") return "tx_count";
  if (one && m === "balance" && (kind === null || kind === "block")) return "native_balance";
  // metric=totalSupply with an address and a block came in at 16:13 UTC on 2026-11-22 and was refused.
  if (one && m === "total_supply") return "total_supply";
  if (!hasTx && !addresses.length && /^(?:gas_used|gas_limit|base_fee|block_tx_count)$/.test(m) && kind === null) return "block";
  if (kind) return kind;
  return one && m === "" ? "native_balance" : null;
}

/** The `metric` parameter in one spelling: "totalSupply", "total supply" and "total_supply" are one metric. Pure. */
export function metricAlias(metricParam: string): string {
  const m = String(metricParam ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/([a-z])([A-Z])/g, "$1_$2");
  const k = m.replace(/_/g, "");
  if (k === "txcount" || k === "nonce" || k === "transactioncount" || k === "transactionssent") return "tx_count";
  if (k === "balance" || k === "nativebalance" || k === "ethbalance") return "balance";
  if (k === "totalsupply" || k === "supply") return "total_supply";
  if (k === "gasused" || k === "gas" || k === "gasconsumed") return "gas_used";
  if (k === "gaslimit") return "gas_limit";
  if (k === "basefee" || k === "basefeepergas") return "base_fee";
  if (k === "blocktxcount" || k === "blocktransactions") return "block_tx_count";
  return m;
}

/** "What was the ETH balance in gwei of 0x…": six such questions on 23-26 December 2026 were answered in ETH. Pure. */
export function askedSubunit(question: string): "gwei" | "wei" | null {
  const m = /\b(?:in|as)\s+(gwei|wei)\b|\bhow\s+(?:many|much)\s+(gwei|wei)\b|\b(gwei|wei)\s+balance\b/i.exec(question);
  return m ? (m[1] ?? m[2] ?? m[3])!.toLowerCase() as "gwei" | "wei" : null;
}

/** A question that names a day is read at that day's first block (date-block.ts). */
export async function verifyOnchainMetric(question: string, chainParam = "", blockParam = "", addressParam = "", metricParam = ""): Promise<OnchainMetricResult> {
  // A transaction carries its own block.
  const own = statedBlock(question, blockParam);
  if (typeof own !== "number" && !/\b0x[a-fA-F0-9]{64}\b/.test(`${addressParam} ${question}`)) {
    const chain = resolveChain(chainParam, question) ?? "ethereum";
    const day = await dayBlock(question, chain, chainLabel(chain));
    if (day && "fail" in day) return blank("unknown", day.fail, { chain, error: day.error });
    if (day) {
      const r = await readMetric(question.replace(day.text, " "), chainParam, String(day.block), addressParam, metricParam);
      return r.value === null ? r : { ...r, reason: `${day.lead}: ${r.reason} ${day.note}` };
    }
  }
  return readMetric(question, chainParam, blockParam, addressParam, metricParam);
}

async function readMetric(question: string, chainParam = "", blockParam = "", addressParam = "", metricParam = ""): Promise<OnchainMetricResult> {
  const text = `${addressParam} ${question}`;
  const named = resolveChain(chainParam, question);
  const chain = named ?? "ethereum";
  const stated = statedBlock(question, blockParam);
  // Old state needs an archive node, so a stated block asks those too.
  const urls = typeof stated === "number" ? pastRpcs(chain) : RPCS[chain] ?? [];
  const where = `${chainLabel(chain)}${named ? "" : " (no chain was named, so Ethereum was read)"}`;
  const tx = text.match(/\b0x[a-fA-F0-9]{64}\b/)?.[0];
  const addresses = [...new Set((tx ? text.replace(tx, " ") : text).match(/\b0x[a-fA-F0-9]{40}\b/g) ?? [])];
  // "What is the ETH balance of vitalik.eth?" was refused as no readable value (production, 2026-12-25).
  const ens = !tx && !addresses.length ? ensName(text) : null;
  if (ens) {
    const resolved = await resolveEns(ens, TIMEOUT_MS);
    if (!resolved) return blank("unknown", `Unknown: the ENS name ${ens} could not be resolved to an address, so nothing was read. Send the 0x address.`, { error: "ens_unresolved" });
    addresses.push(resolved);
  }
  const sym = addresses.length < 2 ? tokenSymbol(question.replace(/\b0x[a-fA-F0-9]{40,64}\b/g, " ")) : null;
  const symbol = sym && sym !== NATIVE[chain] && knownToken(chain, sym) ? sym : null;
  const read = structuredKind(metricKind(question, Boolean(tx), addresses, symbol), metricParam, addresses, Boolean(tx));
  // An address beside a block number and no figure named is the address's balance, not the block's gas.
  const blockOfAddress = read === "block" && !metricParam.trim() && addresses.length === 1;
  const kind = blockOfAddress && !namesRead(question) ? "native_balance" : read;
  if (blockOfAddress && kind === "block" && question.includes(addresses[0]!)) {
    return blank("insufficient_input", `Not read: what ${addresses[0]} alone used in a block is not a figure this route takes from a chain node, and the block's own figure is not given in its place. It reads ${READABLE}.`, { chain, error: "unsupported_metric" });
  }
  const counted = kind === "native_balance" ? countedToken(question) : null;
  if (counted && !["ETH", "WEI", "GWEI", NATIVE[chain], "MATIC"].includes(counted.toUpperCase())) {
    return blank("insufficient_input", `The balance of ${counted} was not read: ${counted} is not a token this route knows by its symbol. Send the token's contract address with the holder's. No other balance is given in its place.`, { chain, error: "no_token" });
  }
  const unsupported = unsupportedMetric(question, metricParam, kind, symbol ? [symbol] : []);
  if (unsupported) {
    return blank("insufficient_input", `Not read: "${unsupported}" is not a figure this route takes from a chain node, and no other figure is given in its place. It reads ${READABLE}.`, { chain, error: "unsupported_metric" });
  }
  if (!kind || (kind === "block" && stated === null)) {
    return blank("insufficient_input", "No readable on-chain value was named. Name a transaction hash, a contract's storage slot or total supply, an address's balance, or a block number, and the block to read it at (or 'latest').", { error: "no_metric" });
  }
  const head = await readTwo(urls, "eth_blockNumber", [], 1);
  const headBig = head.length ? big(head[0]!.result) : null;
  const headN = headBig === null ? null : Number(headBig);
  if (headN === null) return blank("unknown", `Unknown: no ${where} RPC answered, so nothing was read. This is an outage, not an empty value.`, { chain, metric: kind, error: "upstream_unavailable" });
  if (typeof stated === "number" && stated > headN) {
    return blank("not_found", `Block ${stated.toLocaleString("en-US")} has not been produced on ${where}; the head is ${headN.toLocaleString("en-US")}.`, { chain, metric: kind, error: "future_block" });
  }
  const block = typeof stated === "number" ? stated : headN - (LAG[chain] ?? 1);
  const anchor: "stated" | "latest" = typeof stated === "number" ? "stated" : "latest";
  const at = `at block ${block.toLocaleString("en-US")} on ${where}${anchor === "latest" ? ` (latest, pinned ${LAG[chain] ?? 1} behind the head so both providers read the same block)` : ""}`;
  const base = { chain, metric: kind, block_number: block, block_anchor: anchor } as const;

  if (kind === "tx_receipt") {
    const index = (question + " " + metricParam).match(/\blog(?:[ _-]*index)?\s*[:=#]?\s*(0x[\da-f]+|\d+)\b/i);
    if (index && !Number.isSafeInteger(Number(index[1]))) return blank("insufficient_input", "Invalid log index.", { error: "invalid_log_index" });
    return readReceipt(urls, tx!, chain, where, stated, base, index ? Number(index[1]) : null);
  }
  if (kind === "tx_count") return readTxCount(urls, addresses[0]!, block, at, where, base);
  if (kind === "block") {
    const reads = await readTwo(urls, "eth_getBlockByNumber", [hex(block), false]);
    const blocks = reads.map((r) => r.result as { hash?: string; gasUsed?: string; gasLimit?: string; baseFeePerGas?: string; transactions?: unknown[]; timestamp?: string } | null).filter(Boolean);
    if (!blocks.length) return blank("unknown", `Unknown: no ${where} RPC returned block ${block}.`, { ...base, error: "upstream_unavailable" });
    const b = blocks[0]!;

    const used = big(b.gasUsed) ?? 0n, limit = big(b.gasLimit) ?? 0n, fee = big(b.baseFeePerGas);
    const pct = limit ? Number((used * 10000n) / limit) / 100 : 0;
    const when = b.timestamp ? new Date(Number(big(b.timestamp)) * 1000).toISOString() : null;
    const field = blockField(`${question} ${({ gas_used: "gas used", gas_limit: "gas limit", base_fee: "base fee", block_tx_count: "how many transactions" } as Record<string, string>)[metricAlias(metricParam)] ?? ""}`);
    const pick = (x: typeof b): bigint | null => field === "gas_limit" ? big(x?.gasLimit) : field === "base_fee" ? big(x?.baseFeePerGas)
      : field === "tx_count" ? (Array.isArray(x?.transactions) ? BigInt(x.transactions.length) : null) : big(x?.gasUsed);
    const v = pick(b);
    const agree = blocks.length > 1 && blocks.every(x => x?.hash && /^0x[\da-f]{64}$/i.test(x.hash))
      ? blocks.every(x => x!.hash!.toLowerCase() === b.hash!.toLowerCase() && pick(x!) === v) : null;
    if (agree === false) return blank("providers_disagree", "Block hashes or requested values differ across providers.",
      { ...base, providers_agree: false, providers: reads.map(x => ({ provider: x.provider, value_raw: pick(x.result as typeof b)?.toString() ?? null })) });
    const shown = v === null ? null : field === "base_fee" ? units(v, 9) : v.toString();
    return { ...base, block_hash: b.hash, value: shown, value_raw: v?.toString() ?? null, unit: BLOCK_UNIT[field],
      providers: reads.map((r) => ({ provider: r.provider, value_raw: pick(r.result as typeof b)?.toString() ?? null })),
      providers_agree: agree, verdict: v === null ? "not_found" : "verified", confidence: v === null ? 0 : agree ? 1 : agree === null ? 0.8 : 0.5,
      ...(v === null ? { error: field === "base_fee" ? "no_base_fee" : "field_missing" } : {}),
      source: "eth_getBlockByNumber on public chain nodes",
      reason: blockSentence(field, block, where, b.hash, when, used, limit, pct, fee, b.transactions?.length ?? 0, agree) };
  }

  let call: [string, unknown[]], unit: string, decimals: number | null = null, label: string, holder = "", token = "";
  if (kind === "storage") {
    const slot = question.match(/\bslot\s+(0x[\da-f]+|\d+)\b/i)![1]!;
    const slotHex = slot.startsWith("0x") ? slot : hex(Number(slot));
    token = addresses[0]!;
    call = ["eth_getStorageAt", [token, slotHex, hex(block)]];
    unit = "32-byte word"; label = `Storage slot ${slot} of ${token}`;
  } else if (kind === "native_balance") {
    holder = addresses[0]!;
    call = ["eth_getBalance", [holder, hex(block)]];
    unit = NATIVE[chain] ?? "native units"; decimals = 18; label = `${ens ? `${ens} (${holder})` : holder}'s ${unit} balance`;
    const small = askedSubunit(question);
    if (small) { unit = small; decimals = small === "wei" ? 0 : 9; }
  } else {
    const pair = kind === "token_balance" ? holderAndToken(question, addresses) : { holder: "", token: addresses[0] ?? null };
    holder = pair.holder;
    token = pair.token ?? knownToken(chain, symbol ?? "") ?? "";
    if (!token) return blank("insufficient_input", "Name the token by contract address or a listed symbol (USDC, USDT, DAI, WETH, WBTC, LINK).", { ...base, error: "no_token" });
    const meta = await tokenMeta(urls, token);
    decimals = meta.decimals; unit = meta.symbol ?? symbol ?? "token units";
    const data = kind === "total_supply" ? SEL.totalSupply : `${SEL.balanceOf}${holder.slice(2).toLowerCase().padStart(64, "0")}`;
    call = ["eth_call", [{ to: token, data }, hex(block)]];
    label = kind === "total_supply" ? `${unit}'s total supply (${token})` : `The ${unit} (${token}) balance held by ${holder}`;
  }
  const reads = await readTwo(urls, call[0], call[1]);
  const vals = reads.map((r) => big(r.result));
  const extra = { ...(holder ? { address: holder } : {}), ...(token ? { token_address: token } : {}) };
  if (!reads.length || vals[0] === null) {
    return blank("unknown", `Unknown: no ${where} RPC returned state ${at}. Old blocks need an archive node, and the free providers that are not archives refuse or report the state as pruned.`, { ...base, ...extra, error: "upstream_unavailable" });
  }
  const v = vals[0]!;
  const agree = vals.length > 1 ? vals.every((x) => x === v) : null;
  const shown = kind === "storage" ? `0x${v.toString(16).padStart(64, "0")}` : decimals === null ? v.toString() : units(v, decimals);
  const said = kind === "storage" ? shown : `${readable(shown)} ${unit} (exact: ${shown})`;
  const check = agree ? "Both providers return the same value." : agree === null ? `Read from one provider (${reads[0]!.provider}); no second one answered for that block.` :
    `The providers disagree: ${reads.map((r) => `${r.provider} ${big(r.result)?.toString() ?? "no answer"}`).join("; ")} (raw).`;
  return { ...base, ...extra, value: shown, value_raw: v.toString(), unit,
    providers: reads.map((r, i) => ({ provider: r.provider, value_raw: vals[i]?.toString() ?? null })),
    providers_agree: agree, verdict: agree === false ? "providers_disagree" : "verified", confidence: agree ? 1 : agree === null ? 0.8 : 0.5,
    source: `${call[0]} on public chain nodes`, reason: `${label} ${at} is ${said}. ${check}` };
}

/** An address's nonce at the block, with its native balance read alongside: the intent scores the balance either way. */
async function readTxCount(urls: string[], holder: string, block: number, at: string, where: string,
  base: Pick<OnchainMetricResult, "chain" | "metric" | "block_number" | "block_anchor">): Promise<OnchainMetricResult> {
  const [reads, bals] = await Promise.all([
    readTwo(urls, "eth_getTransactionCount", [holder, hex(block)]),
    readTwo(urls, "eth_getBalance", [holder, hex(block)]),
  ]);
  const vals = reads.map((r) => big(r.result));
  if (!reads.length || vals[0] === null) {
    return blank("unknown", `Unknown: no ${where} RPC returned the transaction count of ${holder} ${at}. Old blocks need an archive node.`, { ...base, address: holder, error: "upstream_unavailable" });
  }
  const n = vals[0]!;
  const agree = vals.length > 1 ? vals.every((x) => x === n) : null;
  const bal = big(bals[0]?.result);
  const coin = NATIVE[base.chain ?? ""] ?? "native units";
  const held = bal === null ? "" : `, and it held ${readable(units(bal, 18))} ${coin} (exact: ${units(bal, 18)})`;
  const check = agree ? "Both providers return the same count." : agree === null ? `Read from one provider (${reads[0]!.provider}).` :
    `The providers disagree: ${reads.map((r) => `${r.provider} ${big(r.result)?.toString() ?? "no answer"}`).join("; ")}.`;
  return { ...base, address: holder, value: n.toString(), value_raw: n.toString(), unit: "transactions", tx_count: Number(n), balance_wei: bal?.toString() ?? null,
    providers: reads.map((r, i) => ({ provider: r.provider, value_raw: vals[i]?.toString() ?? null })),
    providers_agree: agree, verdict: agree === false ? "providers_disagree" : "verified", confidence: agree ? 1 : agree === null ? 0.8 : 0.5,
    source: "eth_getTransactionCount on public chain nodes",
    reason: `${holder} had sent ${n.toLocaleString("en-US")} transaction${n === 1n ? "" : "s"} (its nonce) ${at}${held}. ${check}` };
}

async function readReceipt(urls: string[], tx: string, chain: string, where: string, stated: number | "latest" | null,
  base: Pick<OnchainMetricResult, "chain" | "metric" | "block_number" | "block_anchor">, index: number | null): Promise<OnchainMetricResult> {
  type Receipt = { blockHash?: string; transactionHash?: string; blockNumber?: string; gasUsed?: string; effectiveGasPrice?: string; status?: string; logs?: Array<{ address: string; topics: string[]; data: string; logIndex: string }> };
  const reads = await readTwo(urls, "eth_getTransactionReceipt", [tx]);
  const rs = reads.map((r) => r.result as Receipt | null).filter((r): r is Receipt => Boolean(r));
  if (!rs.length && index !== null) {
    return blank("unknown", "No RPC receipt was available to verify the requested log index.",
      { ...base, block_number: null, tx_hash: tx, error: "receipt_unavailable", requested_log_index: index });
  }
  if (!rs.length) {
    const bs = reads.length ? await blockscoutReceipt(chain, tx) : null;
    if (bs) {
      const fee = bs.fee === null ? null : units(bs.fee, 18);
      const moves = bs.transfers.map((t) => t.token_id !== null ? `token #${t.token_id} of ${t.symbol ?? t.token} from ${t.from} to ${t.to}`
        : `${t.amount === null ? "?" : readable(t.amount)} ${t.symbol ?? t.token} (exact: ${t.amount}) from ${t.from} to ${t.to}`);
      const mismatch = typeof stated === "number" && stated !== bs.block ? ` The question names block ${stated.toLocaleString("en-US")}, but the transaction is in block ${bs.block.toLocaleString("en-US")}.` : "";
      return { ...base, block_number: bs.block, block_anchor: "stated", tx_hash: tx, tx_status: bs.status, gas_used: bs.gas.toString(), fee,
        transfers: bs.transfers, value: bs.gas.toString(), value_raw: bs.gas.toString(), unit: "gas",
        providers: [{ provider: "Blockscout", value_raw: bs.gas.toString() }], providers_agree: null, verdict: "verified", confidence: 0.8,
        source: `Blockscout's transaction index (${BLOCKSCOUT[chain]}); the public RPC nodes returned no receipt`,
        reason: `Transaction ${tx} on ${where}, block ${bs.block.toLocaleString("en-US")}, ${bs.status ?? "status not reported"}: it used ${bs.gas.toLocaleString("en-US")} gas` +
          `${fee ? ` for a fee of ${fee} ${NATIVE[chain] ?? ""}`.trimEnd() : ""}. ` +
          (moves.length ? `Its Transfer log${moves.length > 1 ? "s carry" : " carries"} ${moves.join("; ")}.` : "It emitted no ERC-20 or ERC-721 Transfer log.") +
          `${mismatch} Read from one provider: the public RPC nodes had pruned this receipt, so Blockscout's index was read instead.` };
    }
    return blank(reads.length ? "not_found" : "unknown", reads.length ? `No transaction ${tx} has a receipt on ${where}: the public nodes returned none${BLOCKSCOUT[chain] ? " and Blockscout's index has none" : ""}, so it is not on this chain or not yet mined. Public nodes prune old receipts, so this alone is not proof it never existed.` : `Unknown: no ${where} RPC answered for ${tx}.`, { ...base, tx_hash: tx, error: reads.length ? "not_found" : "upstream_unavailable" });
  }
  const r = rs[0]!;
  const invalid = rs.some(x => !/^0x[\da-f]+$/i.test(x.blockNumber ?? "") || !/^0x[\da-f]+$/i.test(x.gasUsed ?? "") ||
    !Array.isArray(x.logs) || x.logs.some(l => !l) ||
    (x.transactionHash && x.transactionHash.toLowerCase() !== tx.toLowerCase()));
  if (invalid) return blank("unknown", "Incomplete or mismatched receipt.", { ...base, tx_hash: tx, block_number: null, error: "invalid_receipt" });
  const block = Number(big(r.blockNumber));
  const gas = big(r.gasUsed)!, price = big(r.effectiveGasPrice);
  // Compare the data we actually report. Identical gas usage alone cannot identify a receipt.
  const signature = (x: Receipt) => JSON.stringify([x.blockNumber, x.gasUsed, x.status, x.effectiveGasPrice,
    x.logs?.map(l => [l.logIndex, l.address, l.topics, l.data])]).toLowerCase();
  const complete = rs.every(x => x.blockHash && /^0x[\da-f]{64}$/i.test(x.blockHash) && x.transactionHash?.toLowerCase() === tx.toLowerCase());
  const firstSignature = signature(r);
  const conflict = rs.some(x => signature(x) !== firstSignature ||
    (x.blockHash && r.blockHash && x.blockHash.toLowerCase() !== r.blockHash.toLowerCase()));
  if (conflict) return blank("providers_disagree", "Providers returned conflicting block hashes or receipt fields. No value was selected.",
    { ...base, tx_hash: tx, block_number: null, providers_agree: false,
      providers: reads.map(x => ({ provider: x.provider, value_raw: big((x.result as Receipt).gasUsed)?.toString() ?? null })) });
  const agree = rs.length > 1 && complete ? true : null;
  const allLogs = (r.logs ?? []).filter(l => Array.isArray(l.topics) && l.topics[0]?.toLowerCase() === TRANSFER);
  const isWord = (x: string) => /^0x[\da-f]{64}$/i.test(x);
  if (allLogs.some(l => !/^0x[\da-f]{40}$/i.test(l.address) || !/^0x[\da-f]+$/i.test(l.logIndex) ||
    ![3, 4].includes(l.topics.length) || !l.topics.every(isWord) || (l.topics.length === 3 && !isWord(l.data)))) {
    return blank("unknown", "The transaction returned malformed Transfer evidence.", { ...base, tx_hash: tx, block_number: block, error: "invalid_log" });
  }
  const logs = index === null ? allLogs.slice(0, 10) : allLogs.filter(l => big(l.logIndex) === BigInt(index));
  if (index !== null && (!complete || logs.length !== 1)) {
    return blank(complete && !logs.length ? "not_found" : "unknown", "The receipt did not establish a unique Transfer at log index " + index + ".",
      { ...base, block_number: block, tx_hash: tx, requested_log_index: index, error: "log_unverified" });
  }
  const tokens = [...new Set(logs.map((l) => l.address.toLowerCase()))];
  const metas = new Map(await Promise.all(tokens.map(async (t) => [t, await tokenMeta(urls, t)] as const)));
  const transfers: TransferLog[] = logs.map((l) => {
    const nft = l.topics.length === 4;
    const meta = metas.get(l.address.toLowerCase())!;
    const raw = nft ? null : big(l.data);
    return { token: l.address, symbol: meta.symbol, from: topicAddress(l.topics[1]!), to: topicAddress(l.topics[2]!), log_index: Number(big(l.logIndex)),
      amount_raw: raw?.toString() ?? null, amount: raw === null ? null : meta.decimals === null ? raw.toString() : units(raw, meta.decimals),
      token_id: nft ? big(l.topics[3])!.toString() : null };
  });
  const fee = price === null ? null : units(gas * price, 18);
  const status = r.status === "0x1" ? "success" : r.status === "0x0" ? "reverted" : null;
  const mismatch = typeof stated === "number" && stated !== block ? ` The question names block ${stated.toLocaleString("en-US")}, but the transaction is in block ${block.toLocaleString("en-US")}.` : "";
  const moves = transfers.map((t) => t.token_id !== null ? `token #${t.token_id} of ${t.symbol ?? t.token} from ${t.from} to ${t.to}`
    : `${t.amount === null ? "?" : readable(t.amount)} ${t.symbol ?? t.token} (exact: ${t.amount}) from ${t.from} to ${t.to}`);
  const selected = index === null ? undefined : transfers[0];
  return { ...base, block_number: block, block_hash: r.blockHash, ...(index === null ? {} : { requested_log_index: index }), block_anchor: "stated", tx_hash: tx, tx_status: status, gas_used: gas.toString(), fee,
    transfers, value: selected ? selected.token_id ?? selected.amount : gas.toString(),
    value_raw: selected ? selected.token_id ?? selected.amount_raw : gas.toString(),
    unit: selected ? selected.token_id !== null ? "token ID" : selected.symbol ?? "raw units" : "gas",
    providers: reads.map(x => ({ provider: x.provider,
      value_raw: selected ? selected.token_id ?? selected.amount_raw : big((x.result as Receipt).gasUsed)?.toString() ?? null })),
    providers_agree: agree, verdict: "verified", confidence: agree ? 1 : 0.8,
    source: "eth_getTransactionReceipt on public chain nodes",
    reason: (selected ? "Transfer log index " + index + " carries " + moves[0] + ". " : "") +
      `Transaction ${tx} on ${where}, block ${block.toLocaleString("en-US")}, ${status ?? "status not reported"}: it used ${gas.toLocaleString("en-US")} gas` +
      `${fee ? ` for a fee of ${fee} ${NATIVE[chain] ?? ""}`.trimEnd() : ""}. ` +
      (moves.length ? `Its Transfer log${moves.length > 1 ? "s carry" : " carries"} ${moves.join("; ")}.` : "It emitted no ERC-20 or ERC-721 Transfer log.") +
      `${mismatch} ${agree ? "Both providers return the same receipt." : "No independent receipt confirmation."}` };
}
