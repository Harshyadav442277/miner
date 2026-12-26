/**
 * Bitcoin block facts for /hashprice, from two independent keyless sources: a
 * Bitcoin Core RPC (PublicNode) and Blockstream's Esplora API. Each can supply a
 * block's reward and difficulty alone, by different means, so one being down
 * costs the cross-check and not the answer:
 *
 *   RPC      getblockstats gives subsidy and fees; the header gives the target.
 *   Esplora  the block gives the target; the coinbase outputs give the reward.
 *
 * Difficulty is derived here from the block's own compact target (`bits`), not
 * copied from either source's difficulty field.
 */
const RPC = "https://bitcoin-rpc.publicnode.com";
const ESPLORA = "https://blockstream.info/api";
/** Per read. The height is one read, then a block is two in a row beside the 144-block window: 8.5 s at worst. */
const TIMEOUT_MS = Number(process.env.BTC_TIMEOUT_MS ?? 3_000);
const TIP_MS = 2_500;
const WINDOW_MS = 6_000;

export interface BlockRead {
  source: string;
  hash: string;
  height: number;
  time: number;
  difficulty: number;
  /** Subsidy plus fees from the RPC; the coinbase's outputs from Esplora. Null when that part did not load. */
  reward_sats: number | null;
}

/** Difficulty from a compact target such as 0x17021709: difficulty-1 target over the block's target. Pure. */
export function difficultyFromBits(bits: number): number | null {
  if (!Number.isInteger(bits) || bits <= 0) return null;
  const exponent = bits >>> 24;
  const mantissa = bits & 0x7fffff;
  return mantissa ? (0xffff / mantissa) * 2 ** (8 * (0x1d - exponent)) : null;
}

/** The scheduled subsidy at a height, in satoshis. Pure. */
export function subsidySats(height: number): number {
  const halvings = Math.floor(height / 210_000);
  return halvings >= 33 ? 0 : Math.floor(5_000_000_000 / 2 ** halvings);
}

interface RpcReply<T> { id?: number; result?: T; error?: { code?: number; message?: string } | null }

async function post<T>(calls: Array<{ method: string; params: unknown[] }>, timeoutMs = TIMEOUT_MS): Promise<Array<RpcReply<T>> | null> {
  try {
    const r = await fetch(RPC, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(calls.map((c, id) => ({ jsonrpc: "2.0", id, ...c }))),
    });
    if (!r.ok) return null;
    const body = (await r.json()) as Array<RpcReply<T>>;
    // A batch may come back in any order; a refusal comes back as one object.
    return Array.isArray(body) ? calls.map((_, i) => body.find((x) => x.id === i) ?? {}) : null;
  } catch {
    return null;
  }
}

async function esplora<T>(path: string, as: "json" | "text" = "json", timeoutMs = TIMEOUT_MS): Promise<T | null> {
  try {
    const r = await fetch(`${ESPLORA}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
    return r.ok ? ((as === "json" ? await r.json() : await r.text()) as T) : null;
  } catch {
    return null;
  }
}

/** The chain's height now: the higher of the two sources, or null when neither answered. */
export async function tipHeight(): Promise<number | null> {
  const [rpc, esp] = await Promise.all([
    post<number>([{ method: "getblockcount", params: [] }], TIP_MS).then((r) => r?.[0]?.result ?? null),
    esplora<string>("/blocks/tip/height", "text", TIP_MS).then((t) => (t && /^\d+$/.test(t.trim()) ? Number(t) : null)),
  ]);
  const seen = [rpc, esp].filter((n): n is number => typeof n === "number" && Number.isInteger(n));
  return seen.length ? Math.max(...seen) : null;
}

interface Stats { blockhash?: string; height?: number; subsidy?: number; totalfee?: number; time?: number }
interface EsploraBlock { id?: string; height?: number; timestamp?: number; bits?: number }
interface EsploraTx { vin?: Array<{ is_coinbase?: boolean }>; vout?: Array<{ value?: number }> }

export async function rpcBlock(height: number): Promise<BlockRead | null> {
  const stats = (await post<Stats>([{ method: "getblockstats", params: [height, ["blockhash", "height", "subsidy", "totalfee", "time"]] }]))?.[0]?.result;
  if (!stats?.blockhash || stats.height !== height || typeof stats.time !== "number") return null;
  const header = (await post<{ bits?: string; hash?: string }>([{ method: "getblockheader", params: [stats.blockhash] }]))?.[0]?.result;
  const difficulty = header?.hash === stats.blockhash && header.bits ? difficultyFromBits(Number.parseInt(header.bits, 16)) : null;
  if (difficulty === null) return null;
  const reward = typeof stats.subsidy === "number" && typeof stats.totalfee === "number" ? stats.subsidy + stats.totalfee : null;
  return { source: "Bitcoin Core RPC (PublicNode)", hash: stats.blockhash, height, time: stats.time, difficulty, reward_sats: reward };
}

export async function esploraBlock(height: number): Promise<BlockRead | null> {
  const block = (await esplora<EsploraBlock[]>(`/blocks/${height}`))?.find((b) => b.height === height);
  const difficulty = block?.bits ? difficultyFromBits(block.bits) : null;
  if (!block?.id || typeof block.timestamp !== "number" || difficulty === null) return null;
  const coinbase = (await esplora<EsploraTx[]>(`/block/${block.id}/txs/0`))?.[0];
  const outputs = coinbase?.vin?.[0]?.is_coinbase ? (coinbase.vout ?? []).map((v) => v.value) : [];
  const whole = outputs.length > 0 && outputs.every((v) => typeof v === "number");
  return { source: "Blockstream Esplora", hash: block.id, height, time: block.timestamp, difficulty,
    reward_sats: whole ? (outputs as number[]).reduce((a, v) => a + v, 0) : null };
}

/** The mean reward of the `n` blocks ending at `height`, or null unless every one of them was read. */
export async function meanReward(height: number, n = 144): Promise<number | null> {
  if (height < n) return null;
  const size = 24;
  const heights = Array.from({ length: n }, (_, i) => height - i);
  const batches = await Promise.all(Array.from({ length: Math.ceil(n / size) }, (_, k) =>
    post<Stats>(heights.slice(k * size, (k + 1) * size).map((h) => ({ method: "getblockstats", params: [h, ["subsidy", "totalfee"]] })), WINDOW_MS)));
  let sum = 0, read = 0;
  for (const r of batches.flatMap((b) => b ?? [])) {
    if (typeof r.result?.subsidy !== "number" || typeof r.result.totalfee !== "number") return null;
    sum += r.result.subsidy + r.result.totalfee;
    read++;
  }
  return read === n ? sum / n : null;
}

const CHAINLINK_BTC_USD = "0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c";
const ETH_RPCS = ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"];

/**
 * Chainlink's BTC/USD answer on Ethereum (latestRoundData, 8 decimals) and when it was written. An answer older than
 * two hours is refused: the feed's heartbeat is one hour.
 */
export async function btcUsd(now = Date.now()): Promise<{ usd: number; at: number } | null> {
  const read = async (url: string): Promise<{ usd: number; at: number }> => {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(3_000),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: CHAINLINK_BTC_USD, data: "0xfeaf968c" }, "latest"] }) });
    const hex = ((await r.json()) as { result?: string }).result ?? "";
    if (!/^0x[0-9a-f]{320}$/i.test(hex)) throw new Error("no round data");
    const word = (i: number): bigint => BigInt(`0x${hex.slice(2 + i * 64, 66 + i * 64)}`);
    const usd = Number(word(1)) / 1e8, at = Number(word(3));
    if (!(usd > 100 && usd < 1e8) || now / 1000 - at > 7_200) throw new Error("stale or implausible");
    return { usd, at };
  };
  try {
    return await Promise.any(ETH_RPCS.map(read));
  } catch {
    return null;
  }
}
