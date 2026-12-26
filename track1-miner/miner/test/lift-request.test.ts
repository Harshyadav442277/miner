import { test } from "node:test";
import assert from "node:assert/strict";
import { liftRequest } from "../src/lift-request";

const lifted = (path: string, p: Record<string, string>): string => { const s = new URLSearchParams(p); liftRequest(path, s); return s.toString(); };

test("a whole request sent as an identifier becomes the question", () => {
  const q = "What is the current share price of AAPL in US dollars?";
  assert.equal(lifted("/stock-price", { symbol: q }), new URLSearchParams({ query: q }).toString());
  assert.equal(lifted("/convert", { from: "Convert 100 USD to EUR" }), "query=Convert+100+USD+to+EUR");
  assert.equal(lifted("/stock-price", { symbol: q, query: "AAPL now" }), "query=AAPL+now", "a question already sent is kept");
});

test("identifiers and names are left as sent", () => {
  assert.equal(lifted("/stock-price", { symbol: "AAPL" }), "symbol=AAPL");
  assert.equal(lifted("/financial", { symbol: "Bank of New York Mellon" }), "symbol=Bank+of+New+York+Mellon");
  assert.equal(lifted("/translate", { text: "Is this the right way to go?" }), "text=Is+this+the+right+way+to+go%3F", "a text to translate is never a request");
});
