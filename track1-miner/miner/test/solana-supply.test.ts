import { test } from "node:test";
import assert from "node:assert/strict";
import { solanaMint } from "../src/solana-supply";
import { verifyTokenSupply } from "../src/token-supply";

const MINT = "A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6";

test("a Solana mint is read for its supply, and a Tron address is not taken for one", async () => {
  assert.equal(solanaMint(`${MINT} solana`), MINT);
  assert.equal(solanaMint("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"), null);
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ result: { context: { slot: 485955112 }, value: { amount: "6306610524014", decimals: 6 } } }))) as typeof fetch;
  try {
    const r = await verifyTokenSupply("", `${MINT} solana`, "");
    assert.equal(r.total_supply, "6306610.524014");
    assert.equal(r.chain, "solana");
    assert.match(r.reason, /is 6,306,610\.524014 tokens/);
  } finally {
    globalThis.fetch = real;
  }
});

test("a provider's refusal is an outage; only a missing account is not a token", async () => {
  const real = globalThis.fetch;
  const said = async (message: string) => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: { code: -32602, message } }))) as typeof fetch;
    return (await verifyTokenSupply("", `${MINT} solana`, "")).verdict;
  };
  try {
    assert.equal(await said("Indexed requests require a personal token."), "unknown");
    assert.equal(await said("Invalid param: could not find account"), "not_a_token");
  } finally { globalThis.fetch = real; }
});

test("a major SPL token is read by its symbol, one not listed asks for its mint, and SOL is no token", async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (_: unknown, init?: { body?: string }) => {
    asked.push((JSON.parse(init?.body ?? "{}") as { params: string[] }).params[0]!);
    return new Response(JSON.stringify({ result: { context: { slot: 1 }, value: { amount: "7000000000000000", decimals: 6 } } }));
  }) as typeof fetch;
  try {
    for (const [q, token, chain] of [["", "JUP on Solana", ""], ["What is the total supply of JUP on Solana?", "", ""], ["", "JUP", "solana"]] as const) {
      const r = await verifyTokenSupply(q, token, chain);
      assert.deepEqual([r.verdict, r.symbol, r.total_supply], ["verified", "JUP", "7000000000"], `${q}${token}`);
      assert.match(r.reason, /^The total supply of JUP \(mint JUPyiw\w+\) on Solana at slot 1 is 7,000,000,000 JUP/);
    }
    assert.ok(asked.every((m) => m === "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"));
    assert.equal((await verifyTokenSupply("", "NOSUCHCOIN on Solana", "")).error, "mint_needed");
    assert.equal((await verifyTokenSupply("What was the total supply of JUP on Solana in 2024?", "", "")).total_supply, null);
    assert.equal(asked.length, 3, "a past date is not answered with today's supply");
  } finally { globalThis.fetch = real; }
});
