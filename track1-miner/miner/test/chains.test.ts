import { test } from "node:test";
import assert from "node:assert/strict";
import { chainIdsIn } from "../src/chains";
import { namedChains } from "../src/crosschain";
import { resolveChain as gasChain, comparedChains } from "../src/gas";
import { resolveChain as holderChain } from "../src/holders";
import { resolveChain as txChain } from "../src/onchain";
import { walletChain } from "../src/wallet-chain";

test("a chain written by its id is that chain, not Ethereum by default (production, 2026-12-25)", () => {
  assert.equal(gasChain("", "What is gas on chain id 42161 right now?").chain, "arbitrum");
  assert.deepEqual(comparedChains("Compare gas on chain 8453 and chain 10"), ["base", "optimism"]);
  assert.equal(walletChain("USDC balance of 0x28C6c06298d514Db089934071355E5743bf21d60 on chain 8453"), "base");
  assert.equal(holderChain("", "block 20,000,000 transactions on chain id 8453"), "base");
  assert.equal(txChain("", "Did it succeed on chain 137?").chain, "polygon");
  assert.deepEqual(namedChains("deployed on both chain 1 and chain 8453?"), ["ethereum", "base"]);
  assert.deepEqual(namedChains("on chains 1, 10 and 8453"), ["ethereum", "optimism", "base"]);
  assert.deepEqual(chainIdsIn("on-chain 10 transfers at block 1"), []);
});
