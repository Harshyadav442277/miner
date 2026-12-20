/** Compare end-of-block totalSupply snapshots with Transfer logs in (from, to].
 * A zero-address event is an accounting signal, not proof of issuance by itself. */
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO = "0x" + "0".repeat(64);
const hex = (n: number) => "0x" + n.toString(16);
const word = (v: unknown): v is string => typeof v === "string" && /^0x[a-f0-9]{64}$/i.test(v);

export function reconcileSupply(start: unknown, end: unknown, events: unknown, token: string, from: number, to: number) {
  if (!word(start) || !word(end) || !Array.isArray(events)) return null;
  const seen = new Set<string>();
  let minted = 0n, burned = 0n;
  for (const log of events) {
    if (!log || log.removed || typeof log.address !== "string" || log.address.toLowerCase() !== token.toLowerCase()
      || !word(log.data) || !Array.isArray(log.topics) || log.topics.length !== 3 || !log.topics.every(word)
      || log.topics[0].toLowerCase() !== TRANSFER || !word(log.blockHash) || !/^0x[\da-f]+$/i.test(log.logIndex)
      || !/^0x[\da-f]+$/i.test(log.blockNumber) || Number(log.blockNumber) <= from || Number(log.blockNumber) > to) return null;
    const key = BigInt(log.blockNumber) + ":" + BigInt(log.logIndex);
    if (seen.has(key)) return null;
    seen.add(key);
    if (log.topics[1] === ZERO) minted += BigInt(log.data);
    if (log.topics[2] === ZERO) burned += BigInt(log.data);
  }
  const delta = BigInt(end) - BigInt(start);
  return { from_block: from, to_block: to, start_raw: BigInt(start).toString(), end_raw: BigInt(end).toString(),
    delta_raw: delta.toString(), from_zero_raw: minted.toString(), to_zero_raw: burned.toString(),
    reconciled: delta === minted - burned };
}

export class SupplyReadError extends Error {}

async function request(url: string, method: string, params: unknown[]) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new SupplyReadError(r.status === 429 ? "rate_limited" : r.status === 403 ? "access_denied" : "http_error");
  const body = await r.json() as { result?: unknown; error?: unknown };
  if (body.error) throw new SupplyReadError("rpc_error");
  return body.result;
}

export async function supplyWindow(url: string, token: string, from: number, to: number) {
  const read = (block: number) => request(url, "eth_call", [{ to: token, data: "0x18160ddd" }, hex(block)]);
  const [start, end, events] = await Promise.all([read(from), read(to), request(url, "eth_getLogs",
    [{ address: token, fromBlock: hex(from + 1), toBlock: hex(to), topics: [TRANSFER] }])]);
  return reconcileSupply(start, end, events, token, from, to);
}
