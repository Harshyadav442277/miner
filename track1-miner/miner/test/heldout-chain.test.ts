import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { askedDay, blockAtTime, dayBlock } from "../src/date-block";
import { verifyTokenSupply } from "../src/token-supply";
import { checkBalance } from "../src/wallet";
import { verifyOnchainMetric } from "../src/onchain-metric";
import { resolveChain } from "../src/holders";
import { fixedIn, parsePackages } from "../src/securityreview";
import { verifyCrossChain } from "../src/crosschain";
import { classify } from "../src/urlscan";

const NOW = new Date("2026-12-25T12:00:00Z");
const hex = (n: number) => `0x${n.toString(16)}`;
/** A chain of 1000 blocks, uneven: block n of the first 500 is 10 s apart, then 2 s. */
const stamp = (n: number) => 1_700_000_000 + (n <= 500 ? n * 10 : 5_000 + (n - 500) * 2);
const node = (tag: string) => { const n = tag === "latest" ? 1000 : Number(BigInt(tag)); return { number: hex(n), timestamp: hex(stamp(n)) }; };
const rpcStub = (answer: (method: string, params: any[], url: string) => unknown) => (async (url: any, init?: any) => {
  const body = JSON.parse(init?.body ?? "{}");
  const one = (c: any) => ({ jsonrpc: "2.0", id: c.id, result: answer(c.method, c.params, String(url)) });
  return new Response(JSON.stringify(Array.isArray(body) ? body.map(one) : one(body)));
}) as typeof fetch;

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const has = (got: any, want: Record<string, unknown>) => { for (const [k, v] of Object.entries(want)) assert.equal(got?.[k], v, k); };

describe("a day in a question", () => {
  it("is parsed, and today is not the past", () => {
    for (const q of ["on 1 January 2025?", "on January 1st, 2025?", "on 2025-01-01?"]) has(askedDay(q, NOW), { day: "2025-01-01" });
    has(askedDay("yesterday", NOW), { day: "2026-12-24" });
    assert.equal(askedDay("as of December 25, 2026", NOW), null);
    assert.equal(askedDay("total supply now", NOW), null);
    assert.ok("vague" in askedDay("supply in 2025", NOW)!);
    assert.ok("vague" in askedDay("change between 1 January 2025 and 1 February 2025", NOW)!);
  });

  it("becomes the first block at or after its midnight", async () => {
    globalThis.fetch = rpcStub((_m, p) => node(p[0]));
    for (const n of [7, 499, 501, 993]) {
      has(await blockAtTime(["http://a"], stamp(n)), { n });
      has(await blockAtTime(["http://a"], stamp(n) - 1), { n });
    }
    assert.equal(await blockAtTime(["http://a"], stamp(1000) + 1), "future");
  });

  it("is never answered with today's figure when the block cannot be read", async () => {
    globalThis.fetch = rpcStub(() => null);
    has(await dayBlock("USDC supply on 1 January 2025", "ethereum", "Ethereum"), { error: "date_block_unavailable" });
    const supply = await verifyTokenSupply("What was the total supply of USDC on Ethereum on 1 January 2025?");
    has(supply, { total_supply: null, verdict: "unknown" });
    const balance = await checkBalance("What was the ETH balance of 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 on 1 January 2025?");
    has(balance, { balance_eth: null, verdict: "unknown" });
    const metric = await verifyOnchainMetric("How many transactions did the Ethereum block of 1 January 2025 have? on 1 January 2025");
    has(metric, { value: null, verdict: "unknown" });
  });
});

describe("chain words", () => {
  it("does not read 'base fee' as the chain Base", () => {
    assert.notEqual(resolveChain("", "What was the base fee of block 20000000?"), "base");
    assert.equal(resolveChain("", "What is the base gas fee on Base?"), "base");
  });

  it("reads BNB Chain supply on BNB Chain, never Ethereum", async () => {
    const urls: string[] = [];
    globalThis.fetch = rpcStub((m, _p, url) => { urls.push(url); return m === "eth_blockNumber" ? "0x10" : null; });
    const r = await verifyTokenSupply("USDC total supply at block 21000000 on BNB Chain");
    assert.equal(r.chain, "bsc");
    assert.equal(r.total_supply, null);
    assert.ok(urls.every((u) => /bnbchain|binance|bsc/.test(u)), urls.join(" "));
  });
});

describe("package ecosystems", () => {
  const first = (t: string) => { const p = parsePackages(t)[0]!; return `${p.ecosystem}:${p.name}@${p.version}`; };
  it("takes an ecosystem word over the @ default", () => {
    assert.equal(first("Check the openssl crate openssl@0.10.55 (Rust)"), "crates.io:openssl@0.10.55");
    assert.equal(first("Is rails@5.2.0 vulnerable?"), "RubyGems:rails@5.2.0");
    assert.equal(first("Is lodash@4.17.15 vulnerable?"), "npm:lodash@4.17.15");
    assert.equal(first("Is Django 4.2.1 vulnerable?"), "PyPI:django@4.2.1");
  });
});

describe("state and links", () => {
  const who = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

  it("calls a delegated account an account, not a contract", async () => {
    globalThis.fetch = rpcStub((m) => {
      if (m === "eth_getCode") return `0xef0100${"ab".repeat(20)}`;
      if (m === "eth_getBlockByNumber") return { number: "0x10", hash: `0x${"1".repeat(64)}`, timestamp: "0x65000000", stateRoot: `0x${"2".repeat(64)}` };
      return m === "eth_getStorageAt" ? `0x${"0".repeat(64)}` : "0x1";
    });
    const r = await verifyCrossChain(`Is the contract at ${who} the same on Ethereum and Base?`);
    assert.match(r.reason, /not a contract on any of them: it is a wallet with an EIP-7702 delegation/);
    const solana = await verifyCrossChain(`Is ${who} the same on Ethereum and Solana?`);
    assert.match(solana.reason, /^Solana is not a chain read here/);
    const arbitrum = await verifyCrossChain("Check the Ethereum block header held by Arbitrum");
    assert.match(arbitrum.reason, /Base and OP Mainnet/);
  });

  it("answers whether Base holds a supplied block hash as a header check", async () => {
    globalThis.fetch = rpcStub((m) => {
      if (m === "eth_getBlockByHash") return null;
      if (m === "eth_getBlockByNumber") return { number: "0x10", hash: `0x${"3".repeat(64)}`, timestamp: "0x65000000" };
      return m === "eth_call" ? `0x${"3".repeat(64)}` : "0x10";
    });
    const r = await verifyCrossChain(`Is the Ethereum block hash 0x${"1".repeat(64)} the one Base holds?`);
    assert.doesNotMatch(r.reason, /LayerZero/);
    assert.match(r.reason, /Ethereum has no block with the hash|did not|not read/i);
  });

  it("says why a long redirect chain is not confirmed, and flags a bad certificate at its end", () => {
    const hop = (url: string, status: number | null, note?: string) => ({ url, status, ...(note ? { note } : {}) });
    const dns = { status: 0, ips: ["93.184.215.14"], censored: false };
    const base = { url: new URL("https://httpbin.org/redirect/15"), security: dns, open: dns, tls: null, quad9: "passed" };
    const long = classify({ ...base, hops: Array.from({ length: 6 }, (_, i) => hop(`https://httpbin.org/r/${i}`, 302)) } as any);
    assert.match(long.reason, /redirects more than 5 times/);
    const cert = classify({ ...base, hops: [hop("https://httpbin.org/redirect-to", 302), hop("https://expired.badssl.com/", null, "certificate has expired")] } as any);
    assert.equal(cert.verdict, "suspicious");
    assert.match(cert.reason, /expired\.badssl\.com.*certificate fails/);
  });
});

describe("why a past supply is empty", () => {
  it("says there was no contract code at that block", async () => {
    globalThis.fetch = rpcStub((m) => (m === "eth_getCode" ? "0x" : m === "eth_blockNumber" ? "0x2000000" : null));
    const r = await verifyTokenSupply("What was the total supply of USDC on Ethereum at block 5000000?");
    assert.match(r.reason, /no contract code on Ethereum at block 5000000/);
    assert.equal(r.total_supply, null);
  });
});

describe("an ENS name at a past block", () => {
  it("answers the balance, not the block's statistics", async () => {
    const rpc = rpcStub((m) => (m === "eth_getBalance" ? "0x1adb0000000000000000" : m === "eth_getCode" ? "0x" : m === "eth_blockNumber" ? "0x2000000" : { number: "0x1312d00", hash: `0x${"1".repeat(64)}`, timestamp: "0x665ab000", transactions: [] }));
    globalThis.fetch = (async (url: any, init?: any) => String(url).includes("ensideas")
      ? new Response(JSON.stringify({ address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045" })) : rpc(url, init)) as typeof fetch;
    const r = await verifyOnchainMetric("ETH balance of vitalik.eth at block 20000000");
    assert.match(r.reason, /ETH/);
    assert.match(r.reason, /balance|holds/i);
    assert.doesNotMatch(r.reason, /gas of a/);
  });
});

describe("fields the manifest names", () => {
  it("gives the first fixed release after the installed one", () => {
    const v = { affected: [{ package: { name: "Django" }, ranges: [{ type: "ECOSYSTEM", events: [{ fixed: "3.2.1" }, { fixed: "4.0.0" }] }, { type: "GIT", events: [{ fixed: "abc123" }] }] }] };
    assert.equal(fixedIn(v, "django", "3.2.0"), "3.2.1");
    assert.equal(fixedIn(v, "django", "3.2.10"), "4.0.0");
    assert.equal(fixedIn(v, "flask", "1.0.0"), null);
  });
});
