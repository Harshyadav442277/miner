import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePackages } from "../src/securityreview";
import { checkBalance } from "../src/wallet";

const W = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

test("a balance at a named block is read at that block, never replaced with the current one", async () => {
  const real = globalThis.fetch;
  const tags: string[] = [];
  try {
    globalThis.fetch = (async (_u: string, init: { body: string }) => {
      const b = JSON.parse(init.body) as { params: string[] };
      tags.push(b.params[1]!);
      return Response.json({ result: "0xde0b6b3a7640000" });
    }) as unknown as typeof fetch;
    const r = await checkBalance(`What was the ETH balance of ${W} at block 20000000?`);
    assert.match(r.reason, /held 1 ETH on ethereum at block 20,000,000/);
    assert.ok(tags.every((t) => t === "0x1312d00"));
    globalThis.fetch = (async () => Response.json({ error: { message: "pruned" } })) as unknown as typeof fetch;
    const down = await checkBalance(`ETH balance of ${W} at block 20000000`);
    assert.equal(down.balance_eth, null);
    assert.match(down.reason, /current balance is a different figure/);
  } finally { globalThis.fetch = real; }
});

test("a well-known package written with only its version is looked up, not left to a model", () => {
  assert.deepEqual(parsePackages("Is lodash 4.17.20 safe to use?"), [{ ecosystem: "npm", name: "lodash", version: "4.17.20" }]);
  assert.deepEqual(parsePackages("Is log4j-core 2.14.1 affected by any CVE?"), [{ ecosystem: "Maven", name: "org.apache.logging.log4j:log4j-core", version: "2.14.1" }]);
  assert.deepEqual(parsePackages("We upgraded to Python 3.11.2"), []);
});
