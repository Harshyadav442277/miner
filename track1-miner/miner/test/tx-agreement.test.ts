import { test } from "node:test";
import assert from "node:assert/strict";
import { lookupTransaction } from "../src/onchain";
import { applyClaim } from "../src/txclaim";

const HASH = `0x${"1".repeat(64)}`;
const BLOCK_HASH = `0x${"f".repeat(64)}`;
const FROM = `0x${"a".repeat(40)}`, TO = `0x${"b".repeat(40)}`;

async function withRpc(mined: (url: string) => boolean, blockHash: (url: string) => string, run: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string, init?: { body?: string }) => {
    const url = String(input);
    if (!init?.body) return new Response("", { status: 404 });
    const { method } = JSON.parse(init.body) as { method: string };
    const result = method === "eth_getTransactionByHash" ? (mined(url) ? { from: FROM, to: TO, value: "0xde0b6b3a7640000", blockNumber: "0x1978947", blockHash: BLOCK_HASH, input: "0x" } : null)
      : method === "eth_getTransactionReceipt" ? { status: "0x1", gasUsed: "0x5208", logs: [] }
      : method === "eth_getBlockByNumber" ? { hash: blockHash(url), baseFeePerGas: "0x1" } : "0x1978950";
    return Response.json({ result });
  }) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
}

test("a transaction's block is confirmed by a second RPC and named in the first sentence", async () => {
  await withRpc(() => true, () => BLOCK_HASH, async () => {
    const r = await lookupTransaction(HASH, "ethereum");
    assert.match(r.reason, /^Transaction 0x1+ on ethereum succeeded in block 26708295, whose hash 0xf+ is reported identically by \S+ and \S+\. It moved 1 ETH/);
    assert.equal(r.transaction?.block_hash_confirmed_by?.length, 2);
    const claim = applyClaim(r, { to: TO });
    assert.match(claim.reason, /^Yes: the claim holds.* \(block 26708295 on ethereum\)\./);
  });
  await withRpc(() => true, (url) => (url.includes("drpc") ? `0x${"e".repeat(64)}` : BLOCK_HASH), async () => {
    const r = await lookupTransaction(HASH, "ethereum");
    assert.equal(r.confidence, 0.5);
    assert.match(r.reason, /eth\.drpc\.org reports a different block hash/);
  });
});

test("a hash asked about on the wrong chain is reported with the chain it is on", async () => {
  await withRpc((url) => /ethereum|eth\./.test(url), () => BLOCK_HASH, async () => {
    const r = await lookupTransaction(HASH, "base");
    assert.equal(r.verdict, "not_found");
    assert.match(r.reason, /^No: 0x1+ is not a transaction on base; it is on ethereum\. Transaction 0x1+ on ethereum succeeded in block 26708295/);
  });
});
