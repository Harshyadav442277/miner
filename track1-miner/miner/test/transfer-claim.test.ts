import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeTransfers, lookupTransaction } from "../src/onchain";
import { applyClaim, claimedTransfer, sameAmount, transferAnswer } from "../src/txclaim";

// G423, 2026-12-05 audit: "Did transaction 0x… transfer 5 ETH?" read "confirmed" for a transfer of 0.44 ETH; a receipt
// "contains 1 token Transfer event" without saying what moved; a nonexistent Polygon hash read `unknown` because the
// first of its two endpoints refused.

const HASH = `0x${"ab".repeat(32)}`;
const ALICE = "0x1111111111111111111111111111111111111111";
const BOB = "0x2222222222222222222222222222222222222222";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const pad = (a: string): string => `0x${"0".repeat(24)}${a.slice(2)}`;
const word = (n: bigint): string => `0x${n.toString(16).padStart(64, "0")}`;

test("an ERC-20 Transfer log is decoded and an ERC-721 one is not", () => {
  const logs = [
    { address: USDC, topics: [TRANSFER, pad(ALICE), pad(BOB)], data: word(1_250_000_000n) },
    { address: "0x3333333333333333333333333333333333333333", topics: [TRANSFER, pad(ALICE), pad(BOB), word(7n)], data: "0x" },
    { address: USDC, topics: ["0xdeadbeef"], data: "0x" },
  ];
  assert.deepEqual(decodeTransfers(logs), [{ token: USDC, from: ALICE, to: BOB, raw: 1_250_000_000n }]);
});

test("a claim is read as an amount, a symbol and parties", () => {
  assert.deepEqual(claimedTransfer(`Did transaction ${HASH} transfer 5 ETH?`)?.amount, { text: "5 ETH", value: 5, places: 0, symbol: "ETH" });
  assert.deepEqual(claimedTransfer("Was 1,250.50 USDC sent to " + BOB + "?"), { amount: { text: "1,250.50 USDC", value: 1250.5, places: 2, symbol: "USDC" }, to: BOB });
  assert.equal(claimedTransfer(`What is the status of ${HASH}? It needs 12 confirmations.`), null, "a number that is not an amount of a coin");
  assert.equal(sameAmount({ value: 0.444678, places: 6 }, "0.444677692333635"), true, "agreement to the places written");
  assert.equal(sameAmount({ value: 5, places: 0 }, "0.444677692333635"), false);
});

function result(over: Partial<NonNullable<Parameters<typeof applyClaim>[0]["transaction"]>> = {}, verdict: "confirmed" | "reverted" = "confirmed"): Parameters<typeof applyClaim>[0] {
  return { hash: HASH, chain: "ethereum", verdict, confidence: 0.99, reason: "Transaction succeeded in block 1.",
    transaction: { status: verdict, from: ALICE, to: BOB, value_wei: "444677692333635000", value: "0.444677692333635", symbol: "ETH", block_number: 1, block_hash: null,
      receipt_status: "success", method: null, method_selector: null, contract_created: null, token_transfers: 0, token_transfer_details: null, gas_used: null,
      fee_wei: null, confirmations: 6, base_fee_wei: null, base_fee_burned: null, ...over } };
}

test("5 ETH claimed, 0.44 ETH moved: the claim does not hold, and the answer says so first", () => {
  const r = applyClaim(result(), claimedTransfer(`Did transaction ${HASH} transfer 5 ETH?`));
  assert.equal(r.claim_check?.matches, false);
  assert.match(r.reason, /^No: the claim does not hold \(5 ETH\): it moved 0\.444677692333635 ETH, not 5 ETH \(block 1 on ethereum\)\. Transaction succeeded/);
  const ok = applyClaim(result(), claimedTransfer(`Verify that 0.444678 ETH was sent from ${ALICE} to ${BOB} in ${HASH}`));
  assert.equal(ok.claim_check?.matches, true);
  assert.match(ok.reason, /^Yes: the claim holds/);
  const wrongTo = applyClaim(result(), claimedTransfer(`Did ${HASH} send 0.444678 ETH to ${ALICE}?`));
  assert.match(wrongTo.reason, /the recipient was 0x2222222222222222222222222222222222222222, not 0x1111/);
  assert.equal(applyClaim(result(), null).reason, "Transaction succeeded in block 1.", "no claim, no change");
});

test("a reverted transaction moved nothing, and a token claim is checked against the decoded transfer", () => {
  assert.match(applyClaim(result({}, "reverted"), claimedTransfer("Did it transfer 1 ETH?")).reason, /^No: the transaction reverted/);
  const token = result({ value: "0", value_wei: "0", to: USDC, token_transfers: 1,
    token_transfer_details: [{ token: USDC, symbol: "USDC", from: ALICE, to: BOB, amount: "1250", raw: "1250000000" }] });
  assert.equal(applyClaim(token, claimedTransfer(`Did ${HASH} transfer 1,250 USDC to ${BOB}?`)).claim_check?.matches, true);
  const wrong = applyClaim(token, claimedTransfer(`Did ${HASH} transfer 2,000 USDC?`));
  assert.equal(wrong.claim_check?.matches, false);
  assert.match(wrong.reason, /it transferred 1250 USDC, not 2,000 USDC/);
  assert.equal(applyClaim(token, claimedTransfer(`Did ${HASH} transfer 5 ETH?`)).claim_check?.matches, false, "no ETH moved, only a token");
  assert.equal(applyClaim(token, claimedTransfer(`Was anything sent to ${BOB} in ${HASH}?`))?.claim_check?.matches, true, "a party of a token transfer is a party");
});

test("a whole-number claim is exact, a fake token is not the real one, and what cannot be read is not judged (review, 2026-12-05)", () => {
  assert.equal(sameAmount({ value: 5, places: 0 }, "4.6"), false, "5 ETH is not 4.6 ETH");
  assert.equal(sameAmount({ value: 5, places: 0 }, "5"), true);
  const FAKE = "0x4444444444444444444444444444444444444444";
  const detail = (token: string, symbol: string | null, amount: string | null, to = BOB): { token: string; symbol: string | null; from: string; to: string; amount: string | null; raw: string } =>
    ({ token, symbol, from: ALICE, to, amount, raw: "1" });
  const base = { value: "0", value_wei: "0", to: FAKE };
  // A contract that calls itself USDC is not USDC: the claim is matched on the listed contract.
  const spoof = applyClaim(result({ ...base, token_transfers: 1, token_transfer_details: [detail(FAKE, "USDC", "1250")] }), claimedTransfer(`Did ${HASH} transfer 1,250 USDC?`));
  assert.equal(spoof.claim_holds, false);
  assert.match(spoof.reason, /a token named USDC at contract 0x4444444444444444444444444444444444444444, not the real USDC \(0xa0b8/);
  // A token whose symbol or decimals were not read, or a receipt with more events than were read, is not judged.
  const unread = applyClaim(result({ ...base, token_transfers: 1, token_transfer_details: [detail(FAKE, null, null)] }), claimedTransfer(`Did ${HASH} transfer 1,250 USDC?`));
  assert.equal(unread.claim_holds, null);
  assert.match(unread.reason, /^Not established/);
  const cut = applyClaim(result({ ...base, token_transfers: 5, token_transfer_details: [detail(FAKE, "DAI", "1")] }), claimedTransfer(`Did ${HASH} transfer 1,250 USDC?`));
  assert.equal(cut.claim_holds, null, "four events were not read: a USDC transfer among them cannot be ruled out");
  // A token that is not listed cannot be authenticated, so a matching amount is reported as not established.
  const onBase = { ...result({ ...base, token_transfers: 1, token_transfer_details: [detail(FAKE, "LINK", "10")] }), chain: "base" };
  const unlisted = applyClaim(onBase, claimedTransfer(`Did ${HASH} transfer 10 LINK?`));
  assert.equal(unlisted.claim_holds, null);
  assert.match(unlisted.reason, /not a token whose contract this endpoint can authenticate/);
  // A recipient named only by an unlisted token's own event is not proven.
  const party = applyClaim(result({ ...base, token_transfers: 1, token_transfer_details: [detail(FAKE, "XYZ", "1", "0x5555555555555555555555555555555555555555")] }), claimedTransfer(`Was it sent to 0x5555555555555555555555555555555555555555 in ${HASH}?`));
  assert.equal(party.claim_holds, null);
  // Wrapped ether is not ether.
  const weth = applyClaim(result({ ...base, token_transfers: 1, token_transfer_details: [detail("0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", "WETH", "5")] }), claimedTransfer(`Did ${HASH} transfer 5 ETH?`));
  assert.equal(weth.claim_holds, false);
});

function rpcMock(handlers: Record<string, (method: string, params: unknown[]) => unknown>): typeof globalThis.fetch {
  return (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
    const h = handlers[new URL(String(url)).hostname];
    if (!h) throw new Error(`unexpected ${url}`);
    const out = h(body.method, body.params);
    if (out instanceof Response) return out;
    return Response.json({ jsonrpc: "2.0", id: 1, result: out });
  }) as typeof globalThis.fetch;
}

test("a receipt's token transfer is stated as an amount of a named token", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const tx = { from: ALICE, to: USDC, value: "0x0", blockNumber: "0x10", blockHash: "0xbb", gasPrice: "0x1", input: "0xa9059cbb" + "0".repeat(128) };
  const receipt = { status: "0x1", gasUsed: "0x5208", effectiveGasPrice: "0x1", logs: [{ address: USDC, topics: [TRANSFER, pad(ALICE), pad(BOB)], data: word(1_250_000_000n) }] };
  const abiSymbol = `0x${"20".padStart(64, "0")}${"4".padStart(64, "0")}${Buffer.from("USDC").toString("hex").padEnd(64, "0")}`;
  const h = (method: string, params: unknown[]): unknown => {
    if (method === "eth_getTransactionByHash") return tx;
    if (method === "eth_getTransactionReceipt") return receipt;
    if (method === "eth_blockNumber") return "0x20";
    if (method === "eth_getBlockByNumber") return { baseFeePerGas: "0x1" };
    if (method === "eth_call") return (params[0] as { data: string }).data === "0x313ce567" ? word(6n) : (params[0] as { data: string }).data === "0x95d89b41" ? abiSymbol : "0x";
    return null;
  };
  globalThis.fetch = rpcMock({ "ethereum-rpc.publicnode.com": h, "eth.drpc.org": h, "eth.merkle.io": h });
  const r = await lookupTransaction(HASH, "ethereum");
  assert.equal(r.verdict, "confirmed");
  assert.match(r.reason, /^Transaction 0x[0-9a-f]+ on ethereum succeeded in block 16 and transferred 1250 USDC \(contract 0xa0b8[0-9a-f]+\) from 0x1111111111111111111111111111111111111111 to 0x2222222222222222222222222222222222222222\. .*with no ETH attached\..*contains 1 token Transfer event\./);
  assert.doesNotMatch(r.reason, /moved 0 ETH/);
  // Coin and token together: the coin still opens, and the token follows.
  tx.value = "0xde0b6b3a7640000";
  const both = await lookupTransaction(HASH, "ethereum");
  assert.match(both.reason, /It moved 1 ETH from .* It transferred 1250 USDC/);
  tx.value = "0x0";
  // An NFT has a number, not an amount.
  receipt.logs = [{ address: USDC, topics: [TRANSFER, pad(ALICE), pad(BOB), word(77n)], data: "0x" }];
  assert.match((await lookupTransaction(HASH, "ethereum")).reason, /succeeded in block 16 and transferred token #77 of contract 0xa0b8[0-9a-f]+ from 0x1{40} to 0x2{40}\./);
  // A reverted transfer moved nothing.
  receipt.status = "0x0"; receipt.logs = [];
  assert.match((await lookupTransaction(HASH, "ethereum")).reason, /failed and was reverted in block 16.* It attempted to move 0 ETH/);
  assert.deepEqual(r.transaction?.token_transfer_details, [{ token: USDC, symbol: "USDC", from: ALICE, to: BOB, amount: "1250", raw: "1250000000" }]);
});

test("a hash on no chain is not found even when a chain's first endpoint refuses", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const none = (method: string): unknown => (method === "eth_getTransactionByHash" ? null : null);
  const refuse = (): Response => new Response("forbidden", { status: 403 });
  globalThis.fetch = rpcMock({
    "ethereum-rpc.publicnode.com": none, "eth.drpc.org": none, "eth.merkle.io": none,
    "mainnet.base.org": none, "base-rpc.publicnode.com": none, "arb1.arbitrum.io": none, "arbitrum-one-rpc.publicnode.com": none,
    "mainnet.optimism.io": none, "optimism-rpc.publicnode.com": none,
    "polygon-bor-rpc.publicnode.com": refuse, "polygon.drpc.org": none,
    "bsc-rpc.publicnode.com": none, "bsc-dataseed.binance.org": none, "api.avax.network": none, "avalanche-c-chain-rpc.publicnode.com": none,
  });
  const r = await lookupTransaction(HASH, "ethereum", null, false);
  assert.notEqual(r.error, "rpc_unavailable", r.reason);
  assert.equal(r.verdict, "not_found");
});

test("bridged USDC.e is its own contract: a claim of it holds, and a claim of USDC is told which token moved", () => {
  const E = "0x2791bca1f2de4661ed88a30c99a7a9449aa84174";
  const r = { ...result({ value: "0", symbol: "POL", token_transfers: 1, token_transfer_details: [{ token: E, symbol: "USDC", from: ALICE, to: BOB, amount: "299.2531" }] as never }), chain: "polygon" };
  const claim = claimedTransfer(`Buyer says ${HASH} on Polygon paid us 299.2531 USDC.e at ${BOB}.`);
  assert.deepEqual([claim?.amount?.symbol, claim?.to], ["USDC.E", BOB]);
  assert.equal(applyClaim(r, claim).claim_holds, true);
  const plain = applyClaim(r, claimedTransfer("Did it transfer 299.2531 USDC?"));
  assert.equal(plain.claim_holds, false);
  assert.match(plain.reason, /it moved 299\.2531 USDC\.e, the bridged token .* not Circle's native USDC/);
});

test("a verification with no claim says what moved before how it was checked", () => {
  const r = transferAnswer(applyClaim(result(), null));
  assert.equal(r.answer, `Confirmed: transaction ${HASH} succeeded in block 1 on ethereum. It moved 0.444677692333635 ETH from ${ALICE} to ${BOB}.`);
  assert.match(transferAnswer(applyClaim(result({}, "reverted"), null)).answer!, /^Not transferred: .* reverted in block 1/);
  assert.equal(transferAnswer(applyClaim(result(), claimedTransfer("transfer 5 ETH"))).answer, undefined);
});
