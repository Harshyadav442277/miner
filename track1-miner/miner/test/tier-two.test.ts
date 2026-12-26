import { test } from "node:test";
import assert from "node:assert/strict";
import { alertGrade, asksAlert } from "../src/alertcheck";
import { assessScenario } from "../src/fraudscenario";
import { extractIp } from "../src/geo";
import { lookupHolders } from "../src/holders";
import { extractTopic } from "../src/news";
import { findPapers, paperTitle } from "../src/papers";
import { pinnedAsk } from "../src/pinned-balances";
import { verifyCrossChain } from "../src/crosschain";
import { openGate } from "./licence-fixtures";

// Requests routed 19-26 December 2026 and what production answered on 26 December.
async function served(reply: (u: URL, body: unknown) => unknown, run: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: { body?: string }) => { const b = reply(new URL(String(u)), init?.body ? JSON.parse(init.body) : null); return b ? Response.json(b) : new Response("{}", { status: 404 }); }) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
}

test("an IPv4 address keeps its answer when a colon or a port follows it", () => {
  assert.equal(extractIp("Mail server at 103.68.132.146: which country holds this address block?"), "103.68.132.146");
  assert.equal(extractIp("connect to 8.8.8.8:53"), "8.8.8.8");
  assert.equal(extractIp("999.8.8.8: no"), null);
});

test("a request for headlines sent as the topic is read as a request", () => {
  assert.equal(extractTopic("", "What are the latest news headlines on Semiconductors?")?.toLowerCase(), "semiconductors");
  assert.equal(extractTopic("Top headlines about ASX retail shares", "Top headlines about ASX retail shares"), "ASX retail shares");
  assert.equal(extractTopic("", "Boxing Day sales Australia"), "Boxing Day sales Australia");
});

test("a forecast that mentions warnings is a forecast; whether one is in force is an alert question", () => {
  assert.equal(asksAlert("Establish the weather forecast for Multan, Pakistan for the next 24 hours, and state any warnings"), false);
  assert.equal(asksAlert("Is there an active storm alert or severe weather warning for Chennai right now?"), true);
  assert.equal(asksAlert("Is any storm warning in force for Tulsa, Oklahoma right now?"), true);
  assert.equal(alertGrade({ event: "Rip Current Statement", severity: "Moderate", headline: null, ends: null }), "low");
});

test("a payment with only ordinary features is a low risk, and one odd fact withdraws that", () => {
  const usual = "assess fraud likelihood: A long-standing customer pays GBP 32 by card in-store, same city as home address, PIN verified, typical basket. Give risk_level low, medium, high or critical.";
  assert.equal(assessScenario(usual)?.verdict, "low_risk");
  assert.notEqual(assessScenario(usual.replace("typical basket", "typical basket, but on a new device"))?.verdict, "low_risk");
  assert.notEqual(assessScenario("A customer pays by card.")?.verdict, "low_risk");
});

test("balances asked at a block on each chain are read there, and an unread one is not replaced", async () => {
  const q = "Cross-chain state verify at pinned blocks: what is the native balance in wei of 0x0000000000000000000000000000000000000017 on ethereum at block 26662774, and on base at block 72366649? Give exact integer values.";
  assert.deepEqual(pinnedAsk(q), { address: "0x0000000000000000000000000000000000000017", at: [{ chain: "ethereum", block: 26662774 }, { chain: "base", block: 72366649 }] });
  assert.equal(pinnedAsk("Compare contract state of 0x0000000000000000000000000000000000000017 across ethereum and base."), null);
  const one = (b: { id: number; method: string; params: unknown[] }): unknown => ({ jsonrpc: "2.0", id: b.id, result: b.method === "eth_getBalance" ? (b.params[1] === `0x${(26662774).toString(16)}` ? "0x64" : "0x5") : b.method === "eth_blockNumber" ? "0x5000000" : b.method === "eth_getBlockByNumber" ? { number: b.params[0], hash: `0x${"1".repeat(64)}`, timestamp: "0x6700000" } : null });
  await served((_u, b) => (Array.isArray(b) ? b.map(one) : b ? one(b as never) : null), async () => {
    const r = await verifyCrossChain(`${q} ethereum to base`);
    assert.equal(r.consistent, false);
    assert.match(r.reason, /100 wei on Ethereum at block 26,662,774 and 5 wei on Base at block 72,366,649/);
  });
  await served(() => null, async () => {
    const r = await verifyCrossChain(q);
    assert.deepEqual([r.verdict, r.consistent], ["unknown", null]);
  });
});

test("a paper named in quotation marks is a title, and a retraction notice answers for its paper", async () => {
  assert.equal(paperTitle('Who are the first and last authors of "Highly accurate protein structure prediction with AlphaFold"?'), "Highly accurate protein structure prediction with AlphaFold");
  await served((u) => u.host === "api.openalex.org" ? { meta: { count: 41 }, results: [
    { title: "Retraction—Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children", publication_year: 2010, authorships: [], cited_by_count: 651, primary_location: { source: { display_name: "The Lancet" } }, doi: "https://doi.org/10.1016/s0140-6736(10)60175-4" }] } : null, async () => {
    const r = await findPapers("Has Wakefield's 1998 Lancet paper on ileal-lymphoid-nodular hyperplasia been retracted, and when?");
    assert.equal(r.brief, "Yes, retracted; the notice was published in 2010.");
    assert.match(r.reason, /^Yes, it has been retracted: the notice "Retraction—Ileal/);
  });
});

openGate("coingecko");
test("a holder count on BNB Chain is read from the index that covers it, and refused when that has none", async () => {
  const q = "How many holders does token 0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82 have on bsc?";
  await served((u) => u.pathname.startsWith("/api/v2/networks/bsc/tokens/0x0e09") ? { data: { attributes: { name: "PancakeSwap Token", symbol: "Cake", holders: { count: 1893927 } } } } : null, async () => {
    const r = await lookupHolders(q);
    assert.deepEqual([r.chain, r.holders, r.symbol, r.verdict], ["bsc", 1893927, "Cake", "holder_count"]);
    assert.match(r.reason, /PancakeSwap Token \(Cake\) on BNB Chain has 1,893,927 distinct holder addresses/);
  });
  await served(() => null, async () => {
    const r = await lookupHolders(q);
    assert.deepEqual([r.holders, r.error], [null, "count_unavailable"]);
  });
});
