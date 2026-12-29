import { test } from "node:test";
import assert from "node:assert/strict";
import { blockField, holderAndToken, metricAlias, metricKind, statedBlock, structuredKind, unsupportedMetric, verifyOnchainMetric } from "../src/onchain-metric";

const TX = "0x24e20c506fd16546178a03c955bca381376f97b9ff5aefb726abf84dea6c8913";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const VAULT = "0xBA12222222228d8Ba445958a75a0704d566BF2C8";

test("onchain metric: the block anchor is read from the question or the parameter", () => {
  assert.equal(statedBlock("At block 21000000 on ethereum, what gas did it use?"), 21_000_000);
  assert.equal(statedBlock("at block height 21,000,000"), 21_000_000);
  assert.equal(statedBlock("block #19_000_001"), 19_000_001);
  assert.equal(statedBlock("What is the latest USDC balance of 0xabc?"), "latest");
  assert.equal(statedBlock("anything", "latest"), "latest");
  assert.equal(statedBlock("anything", "123"), 123);
  assert.equal(statedBlock("What is the USDC supply?"), null);
});

test("onchain metric: the read is picked from the question", () => {
  assert.equal(metricKind("how much gas did tx use", true, [], null), "tx_receipt");
  assert.equal(metricKind("storage slot 3 of 0x…", false, [USDC], null), "storage");
  assert.equal(metricKind("total supply of USDC at block 1", false, [], "USDC"), "total_supply");
  const WBTC = "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599";
  assert.equal(metricKind("Establish the exact token contract and outstanding supply at a recorded block", false, [WBTC], "WBTC"), "total_supply");
  assert.equal(metricKind("circulating supply of 0x… at block 5", false, [WBTC], null), "total_supply");
  assert.equal(structuredKind(metricKind("WBTC's outstanding supply and its balance", false, [WBTC], "WBTC"), "balance", [WBTC], false), "total_supply");
  assert.equal(metricKind("ETH balance of 0x… at block 5", false, [VAULT], null), "native_balance");
  assert.equal(metricKind("USDC held by 0x…", false, [VAULT], "USDC"), "token_balance");
  assert.equal(metricKind("gas used at block 5", false, [], null), "block");
  assert.equal(metricKind("What is the price of ETH?", false, [], null), null);
  assert.equal(metricKind(`How many transactions has ${VAULT} sent at block 5?`, false, [VAULT], null), "tx_count");
  assert.equal(metricKind("nonce of 0x… at block 5", false, [VAULT], null), "tx_count");
  assert.equal(metricKind("transaction count of 0x… at block 5", false, [VAULT], null), "tx_count");
  assert.equal(metricKind("How many transactions were in block 5?", false, [], null), "block");
});

test("onchain metric: the address named as the token is the token, the other the holder", () => {
  assert.deepEqual(holderAndToken(`balance of token ${USDC} held by ${VAULT}`, [USDC, VAULT]), { holder: VAULT, token: USDC });
  assert.deepEqual(holderAndToken(`how much of ${USDC} does ${VAULT} hold`, [VAULT, USDC]), { holder: VAULT, token: USDC });
  assert.deepEqual(holderAndToken(`balance of ${VAULT}`, [VAULT]), { holder: VAULT, token: null });
});

/** A chain whose RPCs answer from a table; `null` methods answer null, missing ones error. */
function stubRpc(table: Record<string, (params: unknown[]) => unknown>): () => void {
  const real = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    const { method, params } = JSON.parse(init.body) as { method: string; params: unknown[] };
    const f = table[method];
    const body = f ? { jsonrpc: "2.0", id: 1, result: f(params) } : { jsonrpc: "2.0", id: 1, error: { message: "not whitelisted" } };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return () => { globalThis.fetch = real; };
}

const word = (n: bigint): string => `0x${n.toString(16).padStart(64, "0")}`;
const addrTopic = (a: string): string => `0x${a.slice(2).toLowerCase().padStart(64, "0")}`;

test("onchain metric: a receipt gives gas, fee and the Transfer amount, and a wrong block is said", async () => {
  const restore = stubRpc({
    eth_blockNumber: () => "0x1922000",
    eth_getTransactionReceipt: () => ({
      blockNumber: "0x1406f40", transactionHash: TX, blockHash: "0x" + "a".repeat(64), gasUsed: "0x409ad", effectiveGasPrice: "0x4a817c800", status: "0x1",
      logs: [{ address: USDC, logIndex: "0x5", data: word(7_534_659_460n),
        topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", addrTopic(VAULT), addrTopic(USDC)] }],
    }),
    eth_call: (p) => ((p[0] as { data: string }).data === "0x313ce567" ? word(6n)
      : `0x${"20".padStart(64, "0")}${"4".padStart(64, "0")}${Buffer.from("USDC").toString("hex").padEnd(64, "0")}`),
  });
  try {
    const a = await verifyOnchainMetric(`At block 21000001 on ethereum, what did the Transfer log in tx ${TX} carry and how much gas did it use?`);
    assert.equal(a.verdict, "verified");
    assert.equal(a.metric, "tx_receipt");
    assert.equal(a.block_number, 21_000_000);
    assert.equal(a.gas_used, "264621");
    assert.equal(a.fee, "0.00529242");
    assert.equal(a.transfers?.[0]?.amount, "7534.65946");
    assert.equal(a.transfers?.[0]?.symbol, "USDC");
    assert.equal(a.providers_agree, true);
    assert.match(a.reason, /names block 21,000,001, but the transaction is in block 21,000,000/);
  } finally { restore(); }
});

test("onchain metric: no answer is unknown, never a zero; a future block is refused", async () => {
  let restore = stubRpc({ eth_blockNumber: () => "0x10" });
  try {
    const a = await verifyOnchainMetric(`What was the ETH balance of ${VAULT} at block 5?`);
    assert.equal(a.verdict, "unknown");
    assert.equal(a.value, null);
    const f = await verifyOnchainMetric("How much gas did block 99 use?");
    assert.equal(f.verdict, "not_found");
    assert.equal(f.error, "future_block");
  } finally { restore(); }
  restore = stubRpc({});
  try {
    const down = await verifyOnchainMetric("How much gas did block 5 use?");
    assert.equal(down.verdict, "unknown");
    assert.equal(down.error, "upstream_unavailable");
  } finally { restore(); }
});

test("onchain metric: the intent's structured metric param picks the read (epoch 8 scored 0 without it)", () => {
  const A = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
  assert.equal(structuredKind(null, "balance", [A], false), "native_balance");
  assert.equal(structuredKind(null, "", [A], false), "native_balance");
  assert.equal(structuredKind(null, "tx_count", [A], false), "tx_count");
  assert.equal(structuredKind("block", "tx_count", [A], false), "tx_count", "a stated metric beats a block cue in the words");
  assert.equal(structuredKind("block", "balance", [A], false), "native_balance");
  assert.equal(structuredKind(null, "tx_count", [A], true), null);
  assert.equal(structuredKind(null, "gas_used", [A], false), null);
  assert.equal(structuredKind(null, "balance", [], false), null);
  assert.equal(structuredKind(null, "balance", [A, USDC], false), null);
  assert.equal(structuredKind("total_supply", "balance", [A], false), "total_supply");
  assert.equal(structuredKind(null, "balance", [A], true), null);
});

test("onchain metric: metric=tx_count answers the nonce at the block, with the balance the intent scores", async () => {
  const restore = stubRpc({
    eth_blockNumber: () => "0x100",
    eth_getTransactionCount: (p) => (p[1] === "0x10" ? "0x2a" : "0x0"),
    eth_getBalance: (p) => (p[1] === "0x10" ? "0xde0b6b3a7640000" : "0x0"),
  });
  try {
    const r = await verifyOnchainMetric("", "ethereum", "16", VAULT, "tx_count");
    assert.equal(r.metric, "tx_count");
    assert.equal(r.verdict, "verified");
    assert.equal(r.tx_count, 42);
    assert.equal(r.value_raw, "42");
    assert.equal(r.unit, "transactions");
    assert.equal(r.block_number, 16);
    assert.equal(r.address, VAULT);
    assert.equal(r.balance_wei, "1000000000000000000");
    assert.match(r.reason, /sent 42 transactions \(its nonce\) at block 16/);
  } finally { restore(); }
});

test("onchain metric: a block's value is the figure the question asks for, in its unit", async () => {
  assert.equal(blockField("What was the gas limit of block 20000000?"), "gas_limit");
  assert.equal(blockField("block 20000000 base fee"), "base_fee");
  assert.equal(blockField("How much gas did block 5 use?"), "gas_used");
  assert.equal(blockField("How many transactions were in block 5?"), "tx_count");
  assert.equal(blockField("Tell me about block 5"), "gas_used");
  const blk = { hash: "0x" + "a".repeat(64), gasUsed: "0xa936dc", gasLimit: "0x1c9c380", baseFeePerGas: "0x12643ff14", transactions: ["0x1", "0x2", "0x3"], timestamp: "0x6666" };
  const restore = stubRpc({ eth_blockNumber: () => "0x2000000", eth_getBlockByNumber: (p) => (p[0] === "0x1312d00" ? blk : null) });
  try {
    const limit = await verifyOnchainMetric("What was the gas limit of block 20000000 on ethereum?");
    assert.deepEqual([limit.value_raw, limit.unit, limit.verdict], ["30000000", "gas", "verified"]);
    const fee = await verifyOnchainMetric("What was the base fee of block 20000000 on ethereum?");
    assert.deepEqual([fee.value, fee.value_raw, fee.unit], ["4.936957716", "4936957716", "gwei"]);
    assert.match(fee.reason, /base fee of 4\.936957716 gwei/);
    const used = await verifyOnchainMetric("How much gas did block 20000000 on ethereum use?");
    assert.deepEqual([used.value_raw, used.unit], ["11089628", "gas"]);
    const count = await verifyOnchainMetric("How many transactions were in block 20000000 on ethereum?");
    assert.deepEqual([count.value_raw, count.unit], ["3", "transactions"]);
  } finally { restore(); }
  const old = stubRpc({ eth_blockNumber: () => "0x2000000", eth_getBlockByNumber: () => ({ ...blk, baseFeePerGas: undefined }) });
  try {
    const pre = await verifyOnchainMetric("What was the base fee of block 1000000 on ethereum?");
    assert.deepEqual([pre.value, pre.verdict, pre.error], [null, "not_found", "no_base_fee"]);
    assert.match(pre.reason, /no base fee/);
  } finally { old(); }
});

test("the metric parameter is read in any common spelling, and a block figure needs no address (2026-11-22 16:13 UTC)", () => {
  assert.equal(metricAlias("totalSupply"), "total_supply");
  assert.equal(metricAlias("nonce"), "tx_count");
  assert.equal(metricAlias("gasUsed"), "gas_used");
  assert.equal(metricAlias("base fee"), "base_fee");
  assert.equal(structuredKind(null, "totalSupply", [USDC], false), "total_supply");
  assert.equal(structuredKind(null, "nonce", [VAULT], false), "tx_count");
  assert.equal(structuredKind(null, "gas_limit", [], false), "block");
  assert.equal(structuredKind(null, "gas_limit", [VAULT], false), null, "an address with a block metric is not guessed");
  assert.equal(blockField("x gas limit"), "gas_limit");
});

test("statedBlock reads a hex block number as the RPC writes it (2026-12-03 audit)", () => {
  assert.equal(statedBlock("", "0x1406f40"), 21_000_000);
  assert.equal(statedBlock("", "0X1406F40"), 21_000_000);
  assert.equal(statedBlock("", "21000000"), 21_000_000);
});

test("onchain metric: a receipt the RPC nodes have pruned is read from Blockscout's index, not called absent (audit 2026-12-05)", async () => {
  const real = globalThis.fetch;
  let blockscout: "found" | "missing" = "found";
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    if (String(url).includes("eth.blockscout.com")) {
      if (blockscout === "missing") return new Response("{}", { status: 404 });
      return String(url).endsWith("/token-transfers")
        ? Response.json({ items: [{ from: { hash: VAULT }, to: { hash: USDC }, log_index: 5, token: { address_hash: USDC, symbol: "USDC", decimals: "6", type: "ERC-20" }, total: { value: "7534659460", decimals: "6" } }] })
        : Response.json({ status: "ok", result: "success", block_number: 21_000_000, gas_used: "264493", fee: { value: "5377466199323090" } });
    }
    const { method } = JSON.parse(String(init?.body)) as { method: string };
    return Response.json({ jsonrpc: "2.0", id: 1, result: method === "eth_blockNumber" ? "0x1922000" : null });
  }) as typeof fetch;
  try {
    const a = await verifyOnchainMetric(`At block 21000000 on ethereum, what did the Transfer log in tx ${TX} carry and how much gas did it use?`);
    assert.equal(a.verdict, "verified");
    assert.equal(a.gas_used, "264493");
    assert.equal(a.block_number, 21_000_000);
    assert.equal(a.transfers?.[0]?.amount, "7534.65946");
    assert.equal(a.providers_agree, null, "one provider, and the answer says so");
    assert.ok((a.confidence ?? 1) <= 0.8);
    assert.match(a.reason, /pruned this receipt, so Blockscout's index was read instead/);
    blockscout = "missing";
    const none = await verifyOnchainMetric(`How much gas did tx ${TX} use?`);
    assert.equal(none.verdict, "not_found");
    assert.match(none.reason, /Blockscout's index has none/);
    assert.match(none.reason, /not proof it never existed/);
  } finally { globalThis.fetch = real; }
});

test("tx-lookup: a receipt the nodes have pruned is answered from Blockscout's index with status, gas and fee (audit 2026-12-05)", async () => {
  const { lookupTransaction } = await import("../src/onchain");
  const real = globalThis.fetch;
  const H = "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060";
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    if (String(url).includes("eth.blockscout.com")) {
      return String(url).endsWith("/token-transfers") ? Response.json({ items: [] })
        : Response.json({ status: "ok", result: "success", block_number: 46147, gas_used: "21000", fee: { value: "21000000000000000" } });
    }
    const { method } = JSON.parse(String(init?.body)) as { method: string };
    const result = method === "eth_getTransactionByHash"
      ? { hash: H, blockNumber: "0xb443", blockHash: "0x" + "ab".repeat(32), from: "0xa1e4380a3b1f749673e270229993ee55f35663b4", to: "0x5df9b87991262f6ba471f09758cde1c0fc1de734", value: "0x7a69", gasPrice: "0x2d79883d2000", input: "0x", nonce: "0x0" }
      : method === "eth_blockNumber" ? "0x1922000" : null;
    return Response.json({ jsonrpc: "2.0", id: 1, result });
  }) as typeof fetch;
  try {
    const r = await lookupTransaction(H, "ethereum");
    assert.equal(r.verdict, "confirmed", r.reason);
    assert.equal(r.transaction?.gas_used, "21000");
    assert.equal(r.transaction?.receipt_status, "success");
    assert.match(r.reason, /Blockscout's index was read instead/);
    assert.ok(r.confidence <= 0.8);
  } finally { globalThis.fetch = real; }
});

test("tx-lookup: a hash the nodes return null for is checked in Blockscout before it is called nonexistent (audit 2026-12-05)", async () => {
  const { lookupTransaction } = await import("../src/onchain");
  const real = globalThis.fetch;
  const H = "0x5c504ed432cb51138bcf09aa5e8a410dd4a1e204ef84bfed1be16dfba1b22060";
  let indexed = true;
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    if (String(url).includes("eth.blockscout.com")) {
      if (!indexed) return new Response("{}", { status: 404 });
      return String(url).endsWith("/token-transfers") ? Response.json({ items: [] })
        : Response.json({ status: "ok", result: "success", block_number: 46147, gas_used: "21000", fee: { value: "1" }, value: "31337",
          from: { hash: "0xa1E4380A3B1f749673E270229993eE55F35663b4" }, to: { hash: "0x5DF9B87991262F6BA471f09758CDE1c0FC1De734" } });
    }
    if (/blockscout|routescan|layerzero/.test(String(url))) return new Response("{}", { status: 404 });
    return Response.json({ jsonrpc: "2.0", id: 1, result: null });
  }) as typeof fetch;
  try {
    const r = await lookupTransaction(H, "ethereum");
    assert.equal(r.verdict, "confirmed", r.reason);
    assert.equal(r.transaction?.block_number, 46147);
    assert.equal(r.transaction?.value_wei, "31337");
    assert.match(r.reason, /Blockscout's index was read instead/);
    indexed = false;
    const none = await lookupTransaction(H, "ethereum");
    assert.equal(none.verdict, "not_found", "Blockscout has none either: absent");
  } finally { globalThis.fetch = real; }
});

test("receipt confirmation needs the same block hash, status and logs even when gas agrees", async () => {
  for (const changed of [{ blockHash: "0x" + "b".repeat(64) }, { status: "0x0" }, { logs: [{ data: "0x0" }] }]) {
    let n = 0;
    const restore = stubRpc({
      eth_blockNumber: () => "0x2000000",
      eth_getTransactionReceipt: () => ({ blockNumber: "0x100", blockHash: "0x" + "a".repeat(64),
        transactionHash: TX, gasUsed: "0x12", status: "0x1", logs: [], ...(n++ ? changed : {}) }),
    });
    try {
      const answer = await verifyOnchainMetric("Check tx " + TX);
      assert.deepEqual([answer.verdict, answer.providers_agree, answer.value_raw], ["providers_disagree", false, null]);
    } finally { restore(); }
  }
});

test("receipt selection is by actual log index even beyond the display limit", async () => {
  const logs = Array.from({ length: 12 }, (_, i) => ({ logIndex: "0x" + (i + 2).toString(16),
    address: USDC, data: word(BigInt(i + 100)), topics: [
      "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", addrTopic(VAULT), addrTopic(USDC)] }));
  const restore = stubRpc({
    eth_blockNumber: () => "0x2000000",
    eth_getTransactionReceipt: () => ({ blockNumber: "0x100", blockHash: "0x" + "a".repeat(64),
      transactionHash: TX, gasUsed: "0x12", status: "0x1", logs }),
  });
  try {
    const answer = await verifyOnchainMetric("Transfer log index 13 for tx " + TX);
    assert.deepEqual([answer.requested_log_index, answer.transfers?.length, answer.value_raw], [13, 1, "111"]);
    const missing = await verifyOnchainMetric("Transfer log index 1 for tx " + TX);
    assert.deepEqual([missing.verdict, missing.value], ["not_found", null]);
  } finally { restore(); }
});

test("onchain metric: the block figure asked for leads, with the block hash both providers return", async () => {
  const hash = `0x${"c".repeat(64)}`;
  const restore = stubRpc({
    eth_blockNumber: () => "0x1922000",
    eth_getBlockByNumber: () => ({ hash, gasUsed: "0xa9371c", gasLimit: "0x1c9c380", baseFeePerGas: "0x126424eb4", transactions: [1, 2, 3], timestamp: "0x665ba27f" }),
  });
  try {
    const fee = await verifyOnchainMetric("What was the base fee at block 20000000 on Ethereum?");
    assert.match(fee.reason, /^Block 20,000,000 on Ethereum had a base fee of 4\.93\d+ gwei \(mined 2024-06-0/);
    assert.match(fee.reason, /same block hash, 0xc+\.$/);
    assert.match((await verifyOnchainMetric("How many transactions were in block 20000000 on chain id 1?")).reason, /^Block 20,000,000 on Ethereum held 3 transactions/);
  } finally { restore(); }
});

test("a figure this route does not read is refused, never replaced by one it does", async () => {
  const A = "0x1111111111111111111111111111111111111111", H = `0x${"ab".repeat(32)}`;
  const real = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error("nothing should be read"); }) as typeof fetch;
  try {
    for (const [q, metric, address] of [["", "tvl", ""], ["at block 100", "active addresses", ""], ["", "average gas price", A], ["Lending protocol deposits at block 100", "", ""],
      ["What was the block reward at block 100?", "", ""], ["What was the gas price in block 100?", "", ""], ["How much blob gas did block 100 use?", "", ""],
      ["What was the APY of the vault at block 100?", "", A], ["Who is the owner?", "", A], ["What was the FDV of ZZQ at block 100?", "", ""], ["Who mined block 100?", "", ""], ["", "slippage", H], ["What slippage did the trade have?", "", H]] as const) {
      const r = await verifyOnchainMetric(q, "ethereum", "100", address, metric);
      assert.deepEqual([r.verdict, r.error, r.value, r.confidence], ["insufficient_input", "unsupported_metric", null, 0], `${q}|${metric}`);
    }
    assert.equal((await verifyOnchainMetric(`How much gas did ${A} use in block 100?`)).error, "unsupported_metric");
    const token = await verifyOnchainMetric(`How many QZT did ${A} hold at block 100?`);
    assert.deepEqual([token.error, token.value], ["no_token", null]);
  } finally { globalThis.fetch = real; }
});

test("every read is still recognised, by metric or by question", () => {
  for (const q of ["Did 0xabcdef succeed?", "Who sent this transaction, and to whom?", "How much QZT moved in tx 0xabcdef?", "Was the transaction reverted?", "What did it cost?", "Check this transaction"]) assert.equal(unsupportedMetric(q, "", "tx_receipt"), null, q);
  for (const m of ["gasUsed", "gas consumed", "gas", "base fee", "baseFeePerGas", "txCount", "transaction count", "nonce", "balanceOf", "ETH balance", "native_balance", "token balance", "total supply",
    "storage slot 3", "Transfer event log", "transfer amount", "transaction fee"]) assert.equal(unsupportedMetric("", m, "block"), null, m);
  for (const q of ["Tell me about block 5 on Base", "What happened in the latest block?", "When was block 5 mined?", "", "How full was block 5?", "How much gas did it burn?", "Check this transaction", "Verify 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 at block 5",
    "How many transactions were in block 5?", "Verify 0x1111111111111111111111111111111111111111 at block 5"]) assert.equal(unsupportedMetric(q, "", "block"), null, q);
});
