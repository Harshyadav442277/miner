import { test } from "node:test";
import assert from "node:assert/strict";
import { macroIndicators } from "../src/macro";

// A separate file: macro.ts caches each URL for three hours inside the process, so the ONS answer of the sibling test would be served here.
test("when the ONS does not answer, UK unemployment falls back to the World Bank annual figure and says so", async (t) => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    if (u.includes("worldbank")) return Response.json([{ page: 1 }, [{ date: "2025", value: 4.7 }]]);
    return new Response("", { status: 503 });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const r = await macroIndicators("What is the current UK unemployment rate?");
  assert.match(r.reason, /4\.7% in 2025 \(World Bank World Development Indicators, annual figure\)/);
});
