import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveChain, lookupHolders as lookupHolders } from "../src/holders";
import { sourceText } from "../src/translate";

test("an ETH balance on Base is read on Base", () => {
  assert.equal(resolveChain("", "What was the ETH balance in gwei of 0x4200000000000000000000000000000000000016 on Base at block 40000000?"), "base");
  assert.equal(resolveChain("", "What is the ETH balance of vitalik.eth?"), "ethereum");
  assert.equal(resolveChain("", "What is the base fee on Ethereum?"), "ethereum");
});

test("the text after the colon is what gets translated", () => {
  assert.equal(sourceText("Translate this sentence into English: 今天天气很好"), "今天天气很好");
  assert.equal(sourceText("Translate this sentence into English"), null);
});

test("a holder count asked on a chain with no index is not read from another chain", async () => {
  const r = await lookupHolders("How many holders does token 0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82 have on solana?");
  assert.equal(r.error, "unsupported_chain");
  assert.match(r.reason, /solana/i);
});
