import { test } from "node:test";
import assert from "node:assert/strict";
import { LEAN_WITHOUT_LICENSING, served } from "../src/envelope";

test("a chat answer leaves source and confidence to detail=full and keeps the mapped brief", () => {
  const b = { answer: "a", brief: "b", reply: "r", reason: "x", verdict: "Yes", source: "Groq", confidence: 0.8, checked_at: "t", receipt: { id: "r" } };
  assert.deepEqual(served("/chat", b, false), { answer: "a", brief: "b", reply: "r", reason: "x", verdict: "Yes", checked_at: "t", receipt: { id: "r" } });
  assert.deepEqual(served("/chat", b, true), b);
  assert.deepEqual(served("/chat", { ...b, error: "upstream_unavailable" }, false), { ...b, error: "upstream_unavailable" });
});

test("a web answer leaves the receipt, articles and duplicate briefs to detail=full and keeps brief and sources", () => {
  const b = { answer: "a", brief: "b", direct_answer: "b", brief_basis: "m", reason: "x", articles: [{ url: "u" }], sources: ["u"],
    background: null, verdict: "answered", confidence: 0.8, checked_at: "t", receipt: { id: "r" } };
  assert.deepEqual(served("/web-search", b, false),
    { answer: "a", brief: "b", reason: "x", sources: ["u"], background: null, verdict: "answered", checked_at: "t" });
  assert.deepEqual(served("/web-search", b, true), b);
});

test("only chat and web leave the licensing block out of the default answer", () => {
  assert.deepEqual([...LEAN_WITHOUT_LICENSING].sort(), ["/chat", "/web-search"]);
});
