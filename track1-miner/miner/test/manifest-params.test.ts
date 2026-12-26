/** The structured parameters each route declares, sent without a `query` (manifest audit, 2026-12-25). */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handleRequest } from "../src/handler";

function get(url: string): Promise<Record<string, any>> {
  return new Promise((resolve) => {
    const req = { method: "GET", url, headers: {} } as unknown as IncomingMessage;
    const res = { writeHead() {}, setHeader() {}, end(b: string) { resolve(JSON.parse(b)); } } as unknown as ServerResponse;
    handleRequest(req, res);
  });
}

const word = (n: bigint): string => `0x${n.toString(16).padStart(64, "0")}`;
const WALLET = "0x28C6c06298d514Db089934071355E5743bf21d60";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const HASH = `0x${"2".repeat(64)}`;

async function stubbed(run: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init?: { body?: string }) => {
    if (!init?.body) return new Response("{}", { status: 404 });
    const one = (c: { id: number; method: string; params: any[] }) => ({ id: c.id, result:
      c.method === "eth_blockNumber" ? "0x1978947" : c.method === "eth_gasPrice" ? "0x3b9aca00"
      : c.method === "eth_getBlockByNumber" ? { number: "0x1978947", hash: `0x${"5".repeat(64)}`, baseFeePerGas: "0x1dcd6500", stateRoot: "0x1" }
      : c.method === "eth_getCode" ? "0x6080" : c.method === "eth_getStorageAt" ? word(0n)
      : c.method === "eth_getTransactionByHash" || c.method === "eth_getTransactionReceipt" ? null
      : c.method === "eth_call" && c.params[0].data === "0xfeaf968c" ? `0x${[1n, 2000n * 10n ** 8n, 1n, BigInt(Math.floor(Date.now() / 1000)), 1n].map((n) => word(n).slice(2)).join("")}`
      : c.method === "eth_call" && c.params[0].data === "0x09bd5a60" ? `0x${"5".repeat(64)}`
      : c.method === "eth_call" ? word(6n) : "0x0" });
    const body = JSON.parse(init.body);
    return Response.json(Array.isArray(body) ? body.map(one) : one(body));
  }) as unknown as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
}

test("wallet-balance reads a structured token by symbol or contract and dates the read", async () => {
  await stubbed(async () => {
    for (const token of ["USDC", USDC]) {
      const r = await get(`/wallet-balance?address=${WALLET}&token=${token}&chain=ethereum`);
      assert.equal(r.token_balances?.[0]?.contract.toLowerCase(), USDC.toLowerCase(), token);
      assert.equal(r.balance_eth, null, token);
      assert.ok(r.as_of);
    }
    assert.equal((await get(`/wallet-balance?address=${WALLET}&token=ZZZQ`)).error, "unsupported_token");
  });
});

test("gas-price returns as_of and the fee in dollars", async () => {
  await stubbed(async () => {
    const r = await get("/gas-price?chain=ethereum");
    assert.equal(r.transfer_fee_usd, 0.042);
    assert.ok(r.as_of);
  });
});

test("cross-chain takes reference and chains for an address, a hash and a block header", async () => {
  await stubbed(async () => {
    for (const chains of ["ethereum,base", "%5B%22ethereum%22%2C%22base%22%5D", "1%2C8453", "%5B1%2C8453%5D"]) {
      const a = await get(`/cross-chain?reference=${USDC}&chains=${chains}`);
      assert.deepEqual(a.chains, ["ethereum", "base"], chains);
      assert.equal(a.consistent, true, chains);
      const h = await get(`/cross-chain?reference=block%20header&chains=${chains}`);
      assert.equal(h.verdict, "verified", chains);
    }
    const t = await get(`/cross-chain?reference=${HASH}&chains=arbitrum,base`);
    assert.equal(t.address, HASH);
  });
});

test("tx-lookup, url-scan and token-supply work from their parameters alone", async () => {
  await stubbed(async () => {
    assert.equal((await get(`/tx-lookup?tx_hash=${HASH}&chain=base`)).hash, HASH);
    assert.equal((await get("/url-scan?url=https%3A%2F%2Fexample.invalid%2F")).url, "https://example.invalid/");
    const s = await get("/token-supply?token=USDC&chain=ethereum&block=20000000");
    assert.equal(s.block_number, 20_000_000);
  });
});

test("tx-lookup reads an address sent as `hash`, and does not read a BNB Chain address as Ethereum", async () => {
  await stubbed(async () => {
    const r = await get(`/tx-lookup?hash=${USDC}&chain=base`);
    assert.notEqual(r.error, "invalid_hash");
    assert.equal(r.chain, "base");
    const bnb = await get(`/tx-lookup?hash=${USDC}&chain=bsc`);
    assert.equal(bnb.error, "unsupported_chain");
    assert.match(bnb.answer, /not read on bsc/);
  });
});
