/** Defects found in the pre-release review of 2026-12-25. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { askedDay } from "../src/date-block";
import { askedBlock, withUsd, type GasResult } from "../src/gas";
import { lookupTransaction } from "../src/onchain";
import { verifyTokenSupply } from "../src/token-supply";

const NOW = new Date("2026-12-25T12:00:00Z");
const HASH = `0x${"2".repeat(64)}`;

test("a day that does not exist is not rolled over to another, and the current month is not a past period", () => {
  assert.ok("vague" in askedDay("USDC supply on 31 February 2025", NOW)!);
  assert.equal(askedDay("USDC supply as of December 2026", NOW), null);
  assert.ok("vague" in askedDay("USDC supply as of November 2026", NOW)!);
  assert.ok("vague" in askedDay("USDC supply in 2025", NOW)!);
});

test("a duration or a share after the word block is not a block height", () => {
  assert.equal(askedBlock("What will gas be in the next block 5 minutes from now?"), null);
  assert.equal(askedBlock("Is a block 12 seconds on Ethereum?"), null);
  assert.equal(askedBlock("gas price at block 20,000,000"), 20_000_000);
  assert.equal(askedBlock("gas price at block 5"), 5);
});

test("a price feed that hangs costs the dollar figure, not the gas answer", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (() => new Promise(() => {})) as typeof fetch;
  try {
    const gas: GasResult = { chain: "ethereum", gwei: 1, base_fee_gwei: 1, priority_gwei: 0, block: 1, verdict: "gas_price", confidence: 0.95, reason: "x" };
    const at = Date.now();
    const r = await withUsd(gas, false);
    assert.deepEqual([r.gwei, r.transfer_fee_usd], [1, null]);
    assert.ok(Date.now() - at < 2_500);
  } finally { globalThis.fetch = real; }
});

test("a chain that hangs does not turn a known absence into a timeout", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = ((input: string, init?: { body?: string }) => {
    if (/base/.test(String(input))) return Promise.resolve(init?.body ? Response.json({ result: null }) : new Response("", { status: 404 }));
    return new Promise(() => {});
  }) as typeof fetch;
  try {
    const at = Date.now();
    const r = await lookupTransaction(HASH, "base");
    assert.equal(r.verdict, "not_found");
    assert.ok(Date.now() - at < 4_000);
  } finally { globalThis.fetch = real; }
});

test("today's date asks for the current supply", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("", { status: 503 })) as typeof fetch;
  try {
    const r = await verifyTokenSupply(`Total supply of USDC on Ethereum on ${new Date().toISOString().slice(0, 10)}`);
    assert.notEqual(r.error, "date_without_block");
  } finally { globalThis.fetch = real; }
});
