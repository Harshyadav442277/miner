import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handleRequest } from "../src/handler";
import { checkBalance } from "../src/wallet";
import { servedChain, unreadChain, walletChain } from "../src/wallet-chain";

// chain=fantom opened with the Ethereum balance and refused only at the end of `reason` (inventory, 2026-12-28).
const ADDRESS = "0x8b224783FE5b3c52B7DB0cb9B1754f8812b75287";

/** Every upstream read is recorded and answered with one coin. */
function stub(t: TestContext): string[] {
  const original = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    urls.push(String(url));
    return Response.json({ result: "0xde0b6b3a7640000" });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  return urls;
}

function get(params: Record<string, string>): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const req = { method: "GET", url: `/wallet-balance?${new URLSearchParams(params)}`, headers: {} } as unknown as IncomingMessage;
    const res = { writeHead() {}, setHeader() {}, end(b: string) { resolve(JSON.parse(b)); } } as unknown as ServerResponse;
    handleRequest(req, res);
  });
}

test("a network that is not read is refused first, with no read of another one", async (t) => {
  const urls = stub(t);
  for (const [params, name] of [
    [{ chain: "fantom" }, "Fantom"],
    [{ chain: "sepolia" }, "the Ethereum test networks"],
    [{ chain: "arbitrum-nova" }, "Arbitrum Nova"],
    [{ chain: "250" }, "250"],
    [{ chain: "imaginary" }, "imaginary"],
    [{ query: `ETH balance of ${ADDRESS} on Base Sepolia` }, "Base testnet"],
    [{ query: `Balance of ${ADDRESS} on Avalanche on 1 January 2025` }, "Avalanche"],
    [{ query: `Balance of ${ADDRESS}, chain id 43114` }, "chain id 43114"],
    [{ query: `Balance of ${ADDRESS} on chain 250` }, "chain id 250"],
    [{ query: `Balance of ${ADDRESS} on the Zora network` }, "Zora"],
    [{ query: `When was ${ADDRESS} deployed?`, chain: "fantom" }, "Fantom"],
    [{ query: "Balance of vitalik.eth on Linea" }, "Linea"],
  ] as Array<[Record<string, string>, string]>) {
    const r = await get({ address: ADDRESS, ...params });
    const at = JSON.stringify(params);
    assert.equal(r.error, "unsupported_chain", at);
    assert.ok(String(r.answer).startsWith(`The balance on ${name} was not read, because this service reads only Ethereum, Base,`), String(r.answer));
    for (const field of ["balance", "balance_eth", "chain", "token_symbol"]) assert.equal(r[field], null, `${field} ${at}`);
    assert.doesNotMatch(String(r.reason), /\d ETH/, at);
  }
  assert.deepEqual(urls, []);
});

test("every spelling of a network that is read still answers for it", async (t) => {
  stub(t);
  for (const [name, chain] of [["ethereum-mainnet", "ethereum"], ["Mainnet", "ethereum"], ["eip155:8453", "base"], ["Base Mainnet", "base"], ["Arbitrum One", "arbitrum"],
    ["OP Mainnet", "optimism"], ["polygon_pos", "polygon"], ["BNB Smart Chain", "bsc"], ["0x38", "bsc"],
    ["BNB Smart Chain (BSC)", "bsc"], ["Polygon (MATIC)", "polygon"], ["Ethereum (ETH)", "ethereum"]] as const) assert.equal(servedChain(name), chain, name);
  assert.equal(servedChain("Ethereum (Sepolia)"), null);
  const r = await get({ address: ADDRESS, chain: "BNB Smart Chain" });
  assert.deepEqual([r.chain, r.balance, r.token_symbol, r.error], ["bsc", 1, "BNB", undefined]);
});

test("no network, or a placeholder for one, is still Ethereum", async (t) => {
  stub(t);
  for (const chain of ["", "unknown", "N/A"]) {
    const r = await get({ address: ADDRESS, chain });
    assert.deepEqual([r.chain, r.balance, r.error], ["ethereum", 1, undefined], chain);
  }
  assert.equal(walletChain("balance on Base", "unknown"), "base");
});

test("a word that is not the network asked about does not refuse the question", () => {
  for (const q of ["Balance of sol.eth", `ETH balance of ${ADDRESS} in BTC`, `Balance of the Gnosis Safe ${ADDRESS}`, `Balance of ${ADDRESS} on the Ethereum network`,
    `Balance of ${ADDRESS} on BNB Smart Chain`, `Balance of ${ADDRESS}, chain id 8453`, `Balance on chain 10 of ${ADDRESS}`, `Balance on chain ${ADDRESS}`, `Wrapped Bitcoin held by ${ADDRESS}`]) assert.deepEqual(unreadChain(q), {}, q);
});

test("a question about a network that is read and one that is not is answered for the first and names the second", async (t) => {
  stub(t);
  const r = await checkBalance(`Balance of ${ADDRESS} on Base and Avalanche`);
  assert.equal(r.chain, "base");
  assert.equal(r.balance_eth, 1);
  assert.match(r.reason, /Avalanche was not read/);
});
