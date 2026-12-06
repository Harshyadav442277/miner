import { test } from "node:test";
import assert from "node:assert/strict";
import { applyClaim, claimedTransfer } from "../src/txclaim";

// Held-out H079 (2026-12-06): a claim of "9,000 USDC" for a real 85.919854 USDC transfer was rightly rejected, but the explanation said
// "the recipient was <the sender>": parties were compared with the transaction's envelope (a contract call) instead of with the one USDC
// transfer in it. When the claimed token moved exactly once, that transfer's own parties are the ones the claim is about.

const HASH = `0x${"cd".repeat(32)}`;
const SENDER = "0xbc0ddcd57801df3aaafd8187f6402d1390fc538a";
const RECIPIENT = "0x7b09fc3bdd9a1eb0059f0c9d391f5d684e0f9918";
const ROUTER = "0x9999999999999999999999999999999999999999";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";

function tx(): Parameters<typeof applyClaim>[0] {
  return { hash: HASH, chain: "ethereum", verdict: "confirmed", confidence: 0.99, reason: "Transaction succeeded in block 1.",
    transaction: { status: "confirmed", from: SENDER, to: ROUTER, value_wei: "0", value: "0", symbol: "ETH", block_number: 1, block_hash: null,
      receipt_status: "success", method: null, method_selector: null, contract_created: null, token_transfers: 1,
      token_transfer_details: [{ token: USDC, symbol: "USDC", from: SENDER, to: RECIPIENT, amount: "85.919854", raw: "85919854" }],
      gas_used: null, fee_wei: null, confirmations: 6, base_fee_wei: null, base_fee_burned: null } };
}

test("a wrong amount on a one-transfer token is rejected with the transfer's own parties, not the envelope's (H079)", () => {
  const r = applyClaim(tx(), claimedTransfer(`Did ${SENDER} send 9,000 USDC to ${RECIPIENT} in ${HASH}?`));
  assert.equal(r.claim_holds, false);
  assert.match(r.reason, /it transferred 85\.919854 USDC, not 9,000 USDC/);
  assert.doesNotMatch(r.reason, /the recipient was/, "the parties of the real transfer match the claim; only the amount is wrong");
  assert.doesNotMatch(r.reason, /the sender was/);
});

test("a wrong party is still named when the amount is right", () => {
  const other = "0x4444444444444444444444444444444444444444";
  const r = applyClaim(tx(), claimedTransfer(`Did ${SENDER} send 85.919854 USDC to ${other} in ${HASH}?`));
  assert.equal(r.claim_holds, false);
  assert.match(r.reason, new RegExp(`the recipient was ${RECIPIENT}, not ${other}`));
});

test("a wrong amount and a wrong recipient are both reported, each with the real party", () => {
  const other = "0x4444444444444444444444444444444444444444";
  const r = applyClaim(tx(), claimedTransfer(`Did ${SENDER} send 9,000 USDC to ${other} in ${HASH}?`));
  assert.equal(r.claim_holds, false);
  assert.match(r.reason, /transferred 85\.919854 USDC, not 9,000 USDC/);
  assert.match(r.reason, new RegExp(`the recipient was ${RECIPIENT}, not ${other}`));
});
