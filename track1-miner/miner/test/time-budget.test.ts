/** The slowest an answer can be when every upstream hangs, against the 11 s watchdog. Timeouts are run, not added up. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mineHashprice } from "../src/hashprice";
import { clearKevCache } from "../src/exploit-feeds";
import { findRoute } from "../src/swap-route";
import { triageVulnerabilities } from "../src/vuln-triage";

/** Upstreams that never answer but honour their abort signal; `answers` may answer some. */
async function hanging(answers: (url: string, body: string) => Response | null, run: () => Promise<{ verdict?: string }>): Promise<[number, string | undefined]> {
  const real = globalThis.fetch;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const said = answers(String(input), String(init?.body ?? ""));
    if (said) return Promise.resolve(said);
    return new Promise((_, fail) => {
      init?.signal?.addEventListener("abort", () => fail(new Error("aborted")));
    });
  }) as typeof fetch;
  // AbortSignal.timeout does not keep the process alive on its own.
  const alive = setInterval(() => {}, 100);
  const at = Date.now();
  try { const r = await run(); return [Date.now() - at, r.verdict]; } finally { clearInterval(alive); globalThis.fetch = real; }
}
const LIMIT = 9_000;

test("a swap route ends inside nine seconds when only the block header answers", async () => {
  const [ms, verdict] = await hanging((_u, b) => (b.includes("eth_getBlockByNumber") ? Response.json({ result: { number: "0x10", timestamp: "0x1", baseFeePerGas: "0x1" } }) : null), () => findRoute("sell 1 ETH for USDC"));
  assert.equal(verdict, "unknown");
  assert.ok(ms < LIMIT, `${ms} ms`);
});

test("a hashprice ends inside nine seconds when only the height answers", async () => {
  const [ms, verdict] = await hanging((_u, b) => (b.includes("getblockcount") ? Response.json([{ id: 0, result: 900000 }]) : null), () => mineHashprice("What is the Bitcoin hashprice today?"));
  assert.equal(verdict, "unknown");
  assert.ok(ms < LIMIT, `${ms} ms`);
});

test("a triage ends inside nine seconds when everything hangs", async () => {
  clearKevCache();
  const [ms, verdict] = await hanging(() => null, () => triageVulnerabilities("CVE-2021-44228"));
  assert.equal(verdict, "unknown");
  assert.ok(ms < LIMIT, `${ms} ms`);
  clearKevCache();
});
