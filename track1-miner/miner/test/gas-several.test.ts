import { test } from "node:test";
import assert from "node:assert/strict";
import { compareGas, severalChains } from "../src/gas";

test("a chain parameter does not end what the question compares", () => {
  assert.deepEqual(severalChains("linea", "Is gas cheaper on Linea than on Scroll?"), { read: ["linea", "scroll"], unread: [] });
  assert.deepEqual(severalChains("op", "Compare Optimism and Celo fees"), { read: ["optimism", "celo"], unread: [] });
  assert.deepEqual(severalChains("", "Which is cheaper now, Gnosis, Sonic or Polygon?"), { read: ["gnosis", "sonic", "polygon"], unread: [] });
  assert.deepEqual(severalChains("polygon", "Is a transfer cheaper on Polygon or Solana?"), { read: ["polygon"], unread: ["Solana"] });
  assert.deepEqual(severalChains("scroll,linea", ""), { read: ["scroll", "linea"], unread: [] });
  for (const [p, q] of [["linea", ""], ["linea", "Is gas high on Linea?"], ["", "What are the base fee and priority fee on Scroll?"], ["scroll", "Gas on Scroll, the Ethereum rollup, low or not?"]] as const) assert.equal(severalChains(p, q), null, q);
});

/** `up` chains answer 1 Gwei for the first URL and so on; every other endpoint is down. */
async function chainsUp<T>(prices: Record<string, number>, run: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const hit = Object.entries(prices).find(([name]) => String(u).includes(name));
    if (!hit) throw new Error("down");
    const { method } = JSON.parse(String(init!.body)) as { method: string };
    const wei = `0x${BigInt(hit[1] * 1e9).toString(16)}`;
    return Response.json({ result: method === "eth_gasPrice" ? wei : { number: "0x64", baseFeePerGas: wei, gasUsed: "0x1", gasLimit: "0x4" } });
  }) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = real; }
}

test("every chain asked about has a figure or is named as having none", async () => {
  await chainsUp({ linea: 3, scroll: 2, celo: 9 }, async () => {
    const three = await compareGas(["linea", "scroll", "celo"]);
    assert.match(three.reason, /^The current gas price is 3\.000 Gwei on Linea .* and 2\.000 Gwei on Scroll .* and 9\.000 Gwei on Celo .*, so Scroll is the lowest\./);
    const gap = await compareGas(["linea", "scroll"], ["Solana"]);
    assert.match(gap.reason, /so Scroll is the lowest of those read: Solana is not read here\./);
    const one = await compareGas(["linea", "sonic"], ["Tron"]);
    assert.equal(one.gwei, 3);
    assert.match(one.reason, /^The networks could not be compared: Sonic did not answer, and Tron is not read here; the current gas price is 3\.000 Gwei on Linea/);
  });
  await chainsUp({}, async () => {
    const none = await compareGas(["linea", "sonic"]);
    assert.deepEqual([none.verdict, none.gwei], ["unknown", null]);
    assert.match(none.reason, /Linea and Sonic did not answer/);
    assert.equal((await compareGas([], ["Solana", "Tron"])).verdict, "unsupported_chain");
  });
});
