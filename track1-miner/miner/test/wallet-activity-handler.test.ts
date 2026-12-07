import { test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handleRequest } from "../src/handler";

// Held-out H071: see wallet-activity-route.test.ts. Needs the handler.ts patch in quality-patch-requests-2026-12-06/.
const FACTORY = "0x1F98431c8aD98523631AE4a59f267346ea31F984";
const ROUTED = `For the contract address ${FACTORY} on ethereum, report its on-chain activity: the date it was deployed and the total number of transactions it has received.`;

function stubUpstreams(): () => void {
  const original = globalThis.fetch;
  const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("blockscout.com") && url.includes("/counters")) return json({ transactions_count: "754", token_transfers_count: "24" });
    if (url.includes("blockscout.com") && url.includes("/transactions/")) return json({ timestamp: "2021-05-04T19:27:00.000000Z", block_number: 12369621 });
    if (url.includes("blockscout.com") && url.includes("/addresses/")) return json({ is_contract: true, creation_transaction_hash: "0xe6b4a3ea1f8b2d6e9f1b5a1f5d0f1d9b4b5c8a6c5f3d1a0b9c8d7e6f5a4b3c2d", hash: FACTORY });
    const method = (JSON.parse(String(init?.body ?? "{}")) as { method?: string }).method;
    if (method === "eth_getCode") return json({ result: "0x60806040" });
    if (method === "eth_getBalance") return json({ result: "0x0" });
    return json({ result: null });
  }) as unknown as typeof globalThis.fetch;
  return () => { globalThis.fetch = original; };
}

function capture(url: string): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const req = { method: "GET", url } as IncomingMessage;
    const res = { writeHead() {}, end(payload?: unknown) { resolve(JSON.parse(String(payload)) as Record<string, unknown>); } } as unknown as ServerResponse;
    handleRequest(req, res);
  });
}

test("/wallet-balance answers the routed deployment-and-transaction-count question as activity, not as a balance", async (t) => {
  const restore = stubUpstreams();
  t.after(restore);
  const body = await capture(`/wallet-balance?query=${encodeURIComponent(ROUTED)}`);
  assert.doesNotMatch(String(body.answer), /native-coin balance/);
  assert.match(String(body.answer), /754/);
  assert.match(String(body.answer), /2021-05-04|May 2021|4 May 2021/);
});
