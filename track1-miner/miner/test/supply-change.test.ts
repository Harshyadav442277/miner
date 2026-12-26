import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyTokenSupply } from "../src/token-supply";

const word = (n: bigint): string => `0x${n.toString(16).padStart(64, "0")}`;
const SYM = `0x${word(32n).slice(2)}${word(4n).slice(2)}${Buffer.from("USDC").toString("hex").padEnd(64, "0")}`;

/** totalSupply is 1,000 USDC up to block 20,000,000 and 1,500 after; publicnode keeps no old state. */
async function withSupply(run: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string, init: { body: string }) => {
    const { method, params } = JSON.parse(init.body) as { method: string; params: Array<{ data?: string } | string> };
    if (method === "eth_blockNumber") return Response.json({ result: "0x1978947" });
    if (method === "eth_getLogs") return Response.json({ error: { message: "range" } });
    if (String(input).includes("publicnode") && params[1] !== "latest") return Response.json({ error: { message: "archive" } });
    const data = (params[0] as { data: string }).data;
    return Response.json({ result: data === "0x18160ddd" ? word((Number(params[1]) <= 20_000_000 ? 1_000n : 1_500n) * 10n ** 6n)
      : data === "0x313ce567" ? word(6n) : data === "0x95d89b41" ? SYM : word(0n) });
  }) as unknown as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
}

test("a change between two distant blocks is stated from both snapshots, for a symbol with no address", async () => {
  await withSupply(async () => {
    const r = await verifyTokenSupply("How did the total supply of USDC change from block 20,000,000 to block 26000000?");
    assert.equal(r.verdict, "verified");
    assert.match(r.reason, /^USDC's total supply on Ethereum \(no chain was named, so Ethereum was read\) rose by 500 USDC between block 20000000 and block 26000000: it was 1000 at block 20000000 and 1500 at block 26000000\./);
    assert.equal(r.providers_agree, true);
    // A short span whose logs are refused still gives the two snapshots.
    const short = await verifyTokenSupply("How much did USDC supply change between blocks 26700000 and 26700100 on Ethereum?");
    assert.match(short.reason, /did not change between block 26700000 and block 26700100/);
    assert.match(short.reason, /events between the blocks were not counted\./);
  });
});

test("a past block is read from nodes that keep it, and two of them are compared", async () => {
  await withSupply(async () => {
    const r = await verifyTokenSupply("What was the total supply of USDC at block 20000000 on Ethereum?");
    assert.equal(r.total_supply, "1000");
    assert.equal(r.providers_agree, true);
    assert.ok(r.providers.every((p) => !p.provider.includes("publicnode")));
  });
});
