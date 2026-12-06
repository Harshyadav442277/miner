import { test } from "node:test";
import assert from "node:assert/strict";
import { walletQuestionIsActivity } from "../src/contractactivity";

// Held-out H071 (2026-12-06): the real routed WALLET_BALANCE_CHECK question "For the contract address 0x1F98... on ethereum, report its
// on-chain activity: the date it was deployed and the total number of transactions it has received." was answered
// "native-coin balance of 0 ETH". The activity path existed for /tx-lookup only.
const FACTORY = "0x1F98431c8aD98523631AE4a59f267346ea31F984";
const ROUTED = `For the contract address ${FACTORY} on ethereum, report its on-chain activity: the date it was deployed and the total number of transactions it has received.`;

test("a balance route question about deployment or transaction count is an activity question; a balance question is not", () => {
  assert.equal(walletQuestionIsActivity(ROUTED), true);
  assert.equal(walletQuestionIsActivity(`When was ${FACTORY} deployed?`), true);
  assert.equal(walletQuestionIsActivity(`What is the ETH balance of ${FACTORY}?`), false);
  assert.equal(walletQuestionIsActivity(`How much ETH does ${FACTORY} hold, and how many transactions has it sent?`), false);
  assert.equal(walletQuestionIsActivity("What is the balance of vitalik.eth?"), false);
  assert.equal(walletQuestionIsActivity("When was it deployed?"), false);
});
