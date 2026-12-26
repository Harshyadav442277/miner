import { test } from "node:test";
import assert from "node:assert/strict";
import { compareStates, type ContractState } from "../src/chainstate";
import { namedChains, verifyCrossChain } from "../src/crosschain";
import { parsePackages } from "../src/securityreview";
import { checkBalance } from "../src/wallet";

const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const HASH = "0x75eee531bb9e2b8d1c3e5fb7b100859180c2d005af02283286458036bdf3852c";
const word = (n: number): string => `0x${n.toString(16).padStart(64, "0")}`;
const SYMBOL = `0x${word(32).slice(2)}${word(4).slice(2)}${Buffer.from("USDC").toString("hex").padEnd(64, "0")}`;
type Call = { id: number; method: string; params: [{ data?: string }, unknown] };

/** Values as Ethereum and Base returned them on 2026-12-25. `ethHash` null is an Ethereum outage. */
async function chains(ethHash: string | null, run: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    const eth = !/base/.test(String(url));
    if (eth && !ethHash) return new Response("", { status: 503 });
    return Response.json((JSON.parse(init.body) as Call[]).map(({ id, method, params }) => ({ id, result:
      method === "eth_blockNumber" ? (eth ? "0x1978947" : "0x47a2056") : method === "eth_getCode" ? (eth ? "0x6080" : "0x") : method === "eth_getTransactionCount" ? (eth ? "0x1" : "0x0")
      : method === "eth_getBalance" ? (eth ? "0x0" : "0x1af809dd768534dd") : method === "eth_getBlockByNumber" ? { hash: ethHash, stateRoot: "0x5ae3" }
      : params[0].data === "0x8381f58a" ? word(0x1978939) : params[0].data === "0x09bd5a60" ? HASH : eth ? (params[0].data === "0x95d89b41" ? SYMBOL : word(6)) : "0x" })));
  }) as unknown as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
}

test("one address on two chains is compared, and the token's own contract on the other chain is named", async () => {
  await chains(HASH, async () => {
    const r = await verifyCrossChain(`Compare contract state of ${USDC} across ethereum and base.`);
    assert.equal(r.consistent, false);
    assert.deepEqual(r.chains, ["ethereum", "base"]);
    assert.match(r.reason, /^Not consistent: 0xA0b8\w+ is a contract on Ethereum \(block [\d,]+\) and has no contract code on Base \(block [\d,]+\)\./);
    assert.match(r.reason, /block 26,708,295.*symbol USDC with 6 decimals/);
    assert.match(r.reason, /USDC on Base is a different contract, 0x833589/);
  });
});

test("the same bytecode is consistent, and different bytecode is not", () => {
  const s = (chain: string, code: string): ContractState => ({ chain, block: 1, is_contract: true, code_bytes: 2, code_sha256: code, nonce: 1, native_balance: 0, symbol: null, decimals: null });
  const same = compareStates(USDC, [s("base", "a"), s("optimism", "a")]);
  assert.equal(same.consistent, true);
  assert.match(same.reason, /identical storage/);
  assert.equal(compareStates(USDC, [s("base", "a"), s("optimism", "b")]).consistent, false);
});

test("Ethereum's block header is checked against the copy Base holds", async () => {
  const q = "Does the Ethereum block header held by Base match Ethereum?";
  await chains(HASH, async () => {
    const r = await verifyCrossChain(q);
    assert.equal(r.verdict, "verified");
    assert.equal(r.header?.l1_block, 26_708_281);
    assert.match(r.reason, /No Merkle-Patricia proof was checked/);
  });
  await chains(`0x${"11".repeat(32)}`, async () => assert.equal((await verifyCrossChain(q)).consistent, false));
  await chains(null, async () => {
    const r = await verifyCrossChain(q);
    assert.equal(r.verdict, "unknown", "an outage is not a mismatch");
    assert.equal(r.consistent, null);
  });
});

test("a proof, or a root at a block of the caller's choosing, is still refused", async () => {
  await chains(HASH, async () => {
    for (const q of ["Verify this Merkle proof of the state root from ethereum on base", "Verify the state root for block 19000000 on ethereum against base"]) {
      assert.equal((await verifyCrossChain(q)).error, "no_reference", q);
    }
  });
  assert.deepEqual(namedChains("from Base mainnet to Arbitrum"), ["base", "arbitrum"]);
  assert.deepEqual(namedChains("mainnet to Base"), ["ethereum", "base"]);
});

test("a wallet balance names the block it was read at, and survives a node without that block", async () => {
  const real = globalThis.fetch;
  try {
    for (const lagging of [false, true]) {
      globalThis.fetch = (async (_u: string, init: { body: string }) => {
        const b = JSON.parse(init.body) as { method: string; params: string[] };
        if (b.method === "eth_blockNumber") return Response.json({ result: "0x1978947" });
        return lagging && b.params[1] !== "latest" ? Response.json({ error: { message: "header not found" } }) : Response.json({ result: "0xde0b6b3a7640000" });
      }) as unknown as typeof fetch;
      const r = await checkBalance(`What is the ETH balance of ${USDC} on ethereum?`);
      assert.equal(r.balance_eth, 1);
      assert.equal(r.block_number, lagging ? undefined : 26_708_295);
      assert.equal(/ on ethereum at block 26,708,295\./.test(r.reason), !lagging);
    }
  } finally { globalThis.fetch = real; }
});

test("a version written before its package is the version checked", () => {
  assert.deepEqual(parsePackages("Is there any advisory that affects version 0.14.0 of the Python package eth-account on PyPI?"), [{ ecosystem: "PyPI", name: "eth-account", version: "0.14.0" }]);
});

test("identical proxy bytecode with different code behind it is not consistent, and the slot is reported", () => {
  const s = (chain: string, impl: string, inner: string | null): ContractState => ({ chain, block: 7, is_contract: true, code_bytes: 2, code_sha256: "a", nonce: 1, native_balance: 0, symbol: null, decimals: null, implementation: impl, implementation_sha256: inner });
  const differ = compareStates(USDC, [s("base", "0x1", "x"), s("optimism", "0x2", "y")]);
  assert.equal(differ.consistent, false);
  assert.match(differ.reason, /^Not consistent: .*proxy with identical bytecode on Base \(block 7\) and OP Mainnet \(block 7\), but the implementations/);
  assert.match(differ.reason, /It is a proxy to 0x2/);
  assert.equal(compareStates(USDC, [s("base", "0x1", "x"), s("optimism", "0x2", "x")]).consistent, true);
  assert.match(compareStates(USDC, [s("base", "0x1", null), s("optimism", "0x2", "x")]).reason, /could not be read, so that was not compared/);
});

test("the implementation slot is read and the code at it compared", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: { body: string }) => Response.json((JSON.parse(init.body) as Array<{ id: number; method: string; params: string[] }>).map(({ id, method, params }) => ({ id, result:
    method === "eth_blockNumber" ? "0x10" : method === "eth_getStorageAt" ? (params[1]!.startsWith("0x3608") ? `0x${"0".repeat(24)}${"b".repeat(40)}` : word(0))
    : method === "eth_getCode" ? (params[0] === USDC ? "0x6080" : /base/.test(String(url)) ? "0x01" : "0x02") : method === "eth_call" ? "0x" : "0x1" })))) as unknown as typeof fetch;
  try {
    const r = await verifyCrossChain(`Is ${USDC} the same contract on chain 1 and chain 8453?`);
    assert.equal(r.consistent, false);
    assert.equal(r.states?.[0]?.implementation, `0x${"b".repeat(40)}`);
    assert.match(r.reason, /run different code/);
  } finally { globalThis.fetch = real; }
});

test("a malformed address, one chain, and a symbol are each answered about contracts, not bridge messages", async () => {
  const bad = await verifyCrossChain("Compare 0x1f9840a85d5aF5bf1D1762F925BDADdC4201F98 on Ethereum versus Arbitrum");
  assert.equal(bad.error, "invalid_address");
  assert.match(bad.reason, /39 characters/);
  assert.equal((await verifyCrossChain(`Is ${USDC} the same on Base?`)).error, "one_chain");
  await chains(HASH, async () => assert.match((await verifyCrossChain("Is USDC the same contract on Base and Ethereum?")).reason, /^No: USDC is not one contract.*0x833589/));
});

test("matching proxies whose implementation was not read are not called consistent", () => {
  const p = (chain: string, inner: string | null): ContractState => ({ chain, block: 1, is_contract: true, code_bytes: 2, code_sha256: "a", nonce: 1, native_balance: 0, symbol: null, decimals: null,
    implementation: `0x${"1".repeat(40)}`, implementation_sha256: inner });
  assert.deepEqual([compareStates(USDC, [p("base", "x"), p("optimism", null)])].map((r) => [r.consistent, r.verdict, r.status]), [[null, "unknown", "not_verified"]]);
  assert.equal(compareStates(USDC, [p("base", "x"), p("optimism", "x")]).consistent, true);
  assert.equal(compareStates(USDC, [p("base", "x"), p("optimism", "y")]).consistent, false);
});
