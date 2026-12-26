import { test } from "node:test";
import assert from "node:assert/strict";
import { askedBlock, askedUsage, getGasAtBlock, withUsage, type GasResult } from "../src/gas";

const now: GasResult = { chain: "base", gwei: 0.006, base_fee_gwei: 0.005, priority_gwei: 0.001, block: 100, verdict: "gas_price", confidence: 0.95, reason: "The current gas price on base is 0.006 Gwei." };

test("what a transfer or a swap costs is answered with a cost, stating the gas assumed and the layer 2 data charge", () => {
  const r = withUsage("How much does a USDC transfer cost on Base?", now);
  assert.match(r.reason, /^A USDC transfer costs about 0\.00000039 ETH on base \(0\.006 Gwei at block 100\), assuming 65,000 gas for it\. On a layer 2/);
  assert.equal(r.estimated_gas, 65_000);
  assert.equal(askedUsage("How much would a Uniswap swap cost in gas on Ethereum?")?.gas, 150_000);
  assert.equal(askedUsage("Is Ethereum or Polygon cheaper to send tokens on?")?.gas, 65_000);
  assert.equal(askedUsage("What is the gas price on Base?"), null);
  assert.equal(withUsage("What is the gas price on Base?", now), now);
});

test("a gas price at a past block is that block's base fee, never the current price", async () => {
  assert.equal(askedBlock("What was the gas price on Ethereum at block 20,000,000?"), 20_000_000);
  const real = globalThis.fetch;
  try {
    globalThis.fetch = (async () => Response.json({ result: { hash: "0xab", baseFeePerGas: "0x126424eb4", timestamp: "0x665ba27f" } })) as unknown as typeof fetch;
    assert.match((await getGasAtBlock("ethereum", 20_000_000)).reason, /^At block 20,000,000 on ethereum \(mined 2024-06-0.*the base fee was 4\.93\d* Gwei/);
    globalThis.fetch = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    const down = await getGasAtBlock("ethereum", 20_000_000);
    assert.equal(down.verdict, "unknown");
    assert.equal(down.gwei, null);
  } finally { globalThis.fetch = real; }
});
