import { test } from "node:test";
import assert from "node:assert/strict";
import { forgetRewards, lastBlockBefore, meanReward } from "../src/btc-chain";
import { mineHashprice, withoutFees } from "../src/hashprice";

const TIP = 981_677, START = Date.parse("2009-01-03T00:00:00Z") / 1000, BITS = 386012937;
const timeOf = (h: number): number => START + h * 570;
const hashOf = (h: number): string => h.toString(16).padStart(64, "0");

async function chain(run: (calls: () => number) => Promise<void>, broken = false): Promise<void> {
  const real = globalThis.fetch;
  let blocks = 0;
  forgetRewards();
  globalThis.fetch = (async (input: string | URL | Request, init?: { body?: string }) => {
    const url = String(input);
    if (url.endsWith("/blocks/tip/height")) return new Response(String(TIP));
    if (url.includes("blockstream.info")) {
      if (url.endsWith("/txs/0")) return Response.json([{ vin: [{ is_coinbase: true }], vout: [{ value: 313_000_000 }] }]);
      const h = Number(url.split("/").pop());
      return Response.json([{ id: hashOf(h), height: h, timestamp: timeOf(h), bits: BITS }]);
    }
    if (!url.includes("bitcoin-rpc")) throw new Error("down");
    const calls = JSON.parse(String(init?.body)) as Array<{ id: number; method: string; params: [number | string, string[]?] }>;
    return Response.json(calls.map((c) => {
      if (c.method === "getblockcount") return { id: c.id, result: TIP };
      if (c.method === "getblockheader") return { id: c.id, result: { hash: c.params[0], bits: BITS.toString(16) } };
      blocks++;
      if (broken && c.params[1]?.length === 1) return { id: c.id, error: { message: "x" } };
      const h = Number(c.params[0]);
      return { id: c.id, result: { blockhash: hashOf(h), height: h, subsidy: 312_500_000, totalfee: 500_000, time: timeOf(h) } };
    }));
  }) as typeof fetch;
  try { await run(() => blocks); } finally { globalThis.fetch = real; }
}

test("the last block before an instant is found, first and last blocks included", async () => {
  await chain(async () => {
    for (const h of [1, 17, 877_258, TIP - 1]) assert.equal(await lastBlockBefore(timeOf(h) + 1, TIP), h);
    assert.equal(await lastBlockBefore(timeOf(TIP) + 1, TIP), TIP);
  });
});

test("a question about a past day is answered from that day's blocks, not from today's", async () => {
  await chain(async () => {
    const r = await mineHashprice("What was the Bitcoin hashprice on 1 January 2025?");
    const end = Date.parse("2025-01-02T00:00:00Z") / 1000;
    assert.ok(timeOf(r.block_height!) < end && timeOf(r.block_height! + 1) >= end);
    assert.equal(r.date, "2025-01-01");
    assert.match(r.reason, /^On 2025-01-01 \(UTC\) the Bitcoin hashprice averaged [\d,.]+ sats per PH\/s per day over the 144 blocks/);
    assert.equal(r.hashprice_usd_per_ph_day, null);
  });
  await chain(async () => assert.equal((await mineHashprice("hashprice on 2025-01-01")).error, "upstream_unavailable"), true);
});

test("a month alone and a day to come are refused, never answered with today's figure", async () => {
  await chain(async () => {
    assert.equal((await mineHashprice("What was the Bitcoin hashprice in January 2024?")).error, "no_day");
    assert.equal((await mineHashprice("What will the hashprice be on 1 January 2099?")).error, "block_not_mined");
  });
});

test("without transaction fees the subsidy alone is used, and pool fees are another matter", async () => {
  assert.equal(withoutFees("hashprice at block height 800000 excluding transaction fees"), true);
  assert.equal(withoutFees("profit before pool fees"), false);
  assert.equal(withoutFees("excluding pool fees"), false);
  await chain(async () => {
    const r = await mineHashprice("hashprice at block 900000 excluding transaction fees");
    assert.equal(r.basis, "subsidy_only");
    assert.equal(r.hashprice_sats_per_ph_day, r.hashprice_excluding_fees_sats_per_ph_day);
    assert.match(r.reason, /excluding transaction fees, is [\d,.]+ sats per PH\/s per day; with that block's fees it is/);
    const full = await mineHashprice("", "900000");
    assert.ok(full.hashprice_sats_per_ph_day! > full.hashprice_excluding_fees_sats_per_ph_day!);
  });
});

test("what a block paid is answered before its hashprice", async () => {
  await chain(async () => assert.match((await mineHashprice("What did Bitcoin block 865,138 pay its miner, split into subsidy and fees?")).reason, /^Bitcoin block 865,138 paid 313,000,000 sats \(312,500,000 subsidy, 500,000 fees\)/));
});

test("blocks read once are not read again, and questions at once share a read", async () => {
  await chain(async (blocks) => {
    await Promise.all([meanReward(TIP), meanReward(TIP), meanReward(TIP)]);
    assert.equal(blocks(), 144);
    await meanReward(TIP + 0);
    assert.equal(blocks(), 144 + 6); // the newest six could still be replaced
  });
});
