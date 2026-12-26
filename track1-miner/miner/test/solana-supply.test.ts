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
