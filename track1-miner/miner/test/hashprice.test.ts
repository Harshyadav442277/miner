import { testClaim } from "../src/hashprice";
import { test } from "node:test";
import assert from "node:assert/strict";
import { difficultyFromBits, subsidySats, type BlockRead } from "../src/btc-chain";
import { askedHeight, hashprice, machineOf, mineHashprice, stateHashprice } from "../src/hashprice";

// Block 980607 as both live sources returned it on 2026-12-25.
const HASH = "0000000000000000000034a51839bc41af0d8b26ce456e4533c2a39e9b6a8dee";
const BITS = 386012937, REWARD = 313686405, TIME = 1797551693, TIP = 981573;

interface Down { rpc?: boolean; esplora?: boolean; eth?: boolean; otherHash?: boolean; missingInWindow?: boolean }
async function live(down: Down, run: (seen: string[]) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  const seen: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: { body?: string }) => {
    const url = String(input);
    if (url.includes("blockstream.info")) {
      if (down.esplora) throw new Error("down");
      if (url.endsWith("/blocks/tip/height")) return new Response(String(TIP));
      if (url.endsWith("/txs/0")) return Response.json([{ vin: [{ is_coinbase: true }], vout: [{ value: REWARD }, { value: 0 }] }]);
      const h = Number(url.split("/").pop());
      return Response.json([{ id: down.otherHash ? "f".repeat(64) : HASH, height: h, timestamp: TIME, bits: BITS }]);
    }
    if (url.includes("bitcoin-rpc")) {
      if (down.rpc) throw new Error("down");
      const calls = JSON.parse(String(init?.body)) as Array<{ id: number; method: string; params: unknown[] }>;
      seen.push(...calls.map((c) => c.method));
      return Response.json(calls.map((c) => {
        if (c.method === "getblockcount") return { id: c.id, result: TIP };
        if (c.method === "getblockheader") return { id: c.id, result: { hash: HASH, bits: "17021709" } };
        if (down.missingInWindow && c.id === 5) return { id: c.id, error: { code: -1, message: "x" } };
        return { id: c.id, result: { blockhash: HASH, height: c.params[0], subsidy: 312500000, totalfee: 1186405, time: TIME } };
      }).reverse());
    }
    if (down.eth) throw new Error("down");
    const w = (n: bigint): string => n.toString(16).padStart(64, "0");
    const now = BigInt(Math.floor(Date.now() / 1000));
    return Response.json({ result: `0x${w(1n)}${w(49_300_00000000n)}${w(now)}${w(now)}${w(1n)}` });
  }) as typeof fetch;
  try { await run(seen); } finally { globalThis.fetch = real; }
}

test("difficulty comes from the compact target, and the subsidy from the schedule", () => {
  assert.ok(Math.abs(difficultyFromBits(BITS)! - 134676186573113.92) < 1);
  assert.equal(difficultyFromBits(0x1d00ffff), 1);
  assert.equal(difficultyFromBits(0), null);
  assert.deepEqual([0, 209_999, 210_000, 840_000, 980_607].map(subsidySats), [5e9, 5e9, 25e8, 312500000, 312500000]);
});

test("the formula gives the published figure for block 980607", () => {
  assert.ok(Math.abs(hashprice(REWARD, difficultyFromBits(BITS)!) - 46855.304829) < 1e-5);
});

test("a height is read from the parameter or the words around it, never from another number", () => {
  assert.equal(askedHeight("980607", ""), 980607);
  assert.equal(askedHeight("840,000", ""), 840000);
  assert.equal(askedHeight("latest", ""), null);
  assert.equal(askedHeight("-5", ""), "bad");
  assert.equal(askedHeight("", "What is the Bitcoin hashprice at block height 940000?"), 940000);
  assert.equal(askedHeight("", "hashprice at block 840,000"), 840000);
  assert.equal(askedHeight("", "profit for 3000 TH/s at 17.5 J/TH and $0.06/kWh"), null);
});

test("machine figures are read with their units", () => {
  assert.deepEqual(machineOf("", "", "an S21 at 17.5 J/TH paying $0.06/kWh"), { efficiency_j_per_th: 17.5, power_usd_per_kwh: 0.06 });
  assert.deepEqual(machineOf("", "", "30 W/TH at 7 cents per kWh"), { efficiency_j_per_th: 30, power_usd_per_kwh: 0.07 });
  assert.deepEqual(machineOf("15", "0.05", ""), { efficiency_j_per_th: 15, power_usd_per_kwh: 0.05 });
  assert.deepEqual(machineOf("", "", "hashprice at block 980607"), { efficiency_j_per_th: null, power_usd_per_kwh: null });
});

test("a stated height is answered from two agreeing sources without the 144-block read", async () => {
  await live({}, async (seen) => {
    const r = await mineHashprice("", "980607");
    assert.equal(r.verdict, "verified");
    assert.ok(Math.abs(r.hashprice_sats_per_ph_day! - 46855.304829) < 1e-5);
    assert.equal(r.sources_agree, true);
    assert.equal(r.fees_sats, 1186405);
    assert.equal(r.block_hash, HASH);
    assert.equal(r.average_144_blocks_sats_per_ph_day, null);
    assert.equal(r.hashprice_usd_per_ph_day, null, "an old block is not priced at today's rate");
    assert.equal(seen.filter((m) => m === "getblockstats").length, 1);
  });
});

test("a profit question at the tip carries the day's average, dollars and the break-even power price", async () => {
  await live({}, async () => {
    const r = await mineHashprice("Is an S21 at 17.5 J/TH profitable at $0.06/kWh right now?");
    assert.equal(r.block_height, TIP);
    assert.ok(r.average_144_blocks_sats_per_ph_day! > 46000);
    const usd = (r.average_144_blocks_sats_per_ph_day! / 1e8) * 49300;
    assert.ok(Math.abs(r.hashprice_usd_per_ph_day! - usd) < 0.001);
    assert.ok(Math.abs(r.machine!.breakeven_usd_per_kwh - usd / 420) < 1e-4);
    assert.ok(Math.abs(r.machine!.margin_usd_per_ph_day! - (usd - 420 * 0.06)) < 0.01);
    assert.match(r.reason, /loses \$/);
  });
});

test("one source down is said; both down is an outage; a disagreement gives no figure", async () => {
  await live({ esplora: true }, async () => {
    const r = await mineHashprice("", "980607");
    assert.equal(r.verdict, "single_source");
    assert.ok(r.hashprice_sats_per_ph_day! > 46855 && r.confidence < 0.9);
  });
  await live({ rpc: true }, async () => {
    const r = await mineHashprice("", "980607");
    assert.deepEqual([r.verdict, r.fees_sats, r.sources], ["single_source", 1186405, ["Blockstream Esplora"]]);
  });
  await live({ rpc: true, esplora: true }, async () => {
    const r = await mineHashprice("", "980607");
    assert.deepEqual([r.verdict, r.hashprice_sats_per_ph_day, r.error], ["unknown", null, "upstream_unavailable"]);
  });
  await live({ otherHash: true }, async () => {
    const r = await mineHashprice("", "980607");
    assert.deepEqual([r.verdict, r.hashprice_sats_per_ph_day], ["sources_disagree", null]);
  });
});

test("a missing block in the window drops the average, never shrinks it", async () => {
  await live({ missingInWindow: true }, async () => {
    const r = await mineHashprice("What is the current Bitcoin hashprice?");
    assert.equal(r.average_144_blocks_sats_per_ph_day, null);
    assert.match(r.reason, /could not be read in full/);
  });
});

test("a future block, a bad height and another coin are refused with the reason", async () => {
  await live({}, async () => {
    assert.equal((await mineHashprice("", "2000000")).verdict, "not_mined");
    assert.equal((await mineHashprice("", "abc")).error, "invalid_height");
    assert.equal((await mineHashprice("What is the Litecoin hashprice?")).error, "unsupported_network");
  });
});

test("a price feed outage leaves dollars out and says so", async () => {
  await live({ eth: true }, async () => {
    const r = await mineHashprice("current hashprice in USD");
    assert.equal(r.hashprice_usd_per_ph_day, null);
    assert.match(r.reason, /BTC\/USD price could not be read/);
  });
});

test("rewards that differ are a disagreement even on the same block", () => {
  const b: BlockRead = { source: "A", hash: HASH, height: 1, time: TIME, difficulty: 1, reward_sats: 5e9 };
  const r = stateHashprice(1, 10, [b, { ...b, source: "B", reward_sats: 5e9 - 1 }], null, false, null, { efficiency_j_per_th: null, power_usd_per_kwh: null });
  assert.equal(r.verdict, "sources_disagree");
});

test("a claim about what hashrate earns is tested only with both units written", () => {
  assert.equal(testClaim("Verify the claim that one TH/s earns more than 1 BTC per day.", 50_170, 25.5)!.holds, false);
  assert.equal(testClaim("Does 100 TH/s earn over 4000 sats a day?", 50_170, 25.5)!.holds, true);
  assert.equal(testClaim("Is the hashprice above $20 per PH/s per day?", 50_170, 25.5)!.holds, true);
  assert.equal(testClaim("Is a 21 J/TH miner profitable at over $0.08 per kWh a day?", 50_170, 25.5), null);
  assert.equal(testClaim("Does one TH/s earn more than 1 per day?", 50_170, 25.5), null);
  assert.equal(machineOf("21.5", "", "Electricity at 0.08 dollars per kWh").power_usd_per_kwh, 0.08);
});

test("a power price is not read as a claim, and a long digit run is read quickly", () => {
  for (const q of ["Does 100 TH/s earn more than $0.08 per kWh costs a day?", "Does 1 PH/s earn over 0.12 dollars per kWh each day?", "Does a TH/s earn under 0.05 USD/kWh a day?"]) {
    assert.equal(testClaim(q, 50_170, 25.5), null, q);
  }
  const started = Date.now();
  machineOf("", "", "1".repeat(1_000));
  assert.ok(Date.now() - started < 500);
});
