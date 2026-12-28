/** One test per cause found in the intents scoring zero on 2026-12-28. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { deadlineAhead } from "../src/event-context";
import { forecastSubject } from "../src/filings";
import { served } from "../src/envelope";
import { pageAnswerFrom, pageText, pageUrl, passages } from "../src/extract-page";
import { auditTarget, sourceFacts } from "../src/token-audit";

const NOW = new Date("2026-12-28T00:00:00Z");

test("event outcome: a deadline's year written later in the rule is the deadline's year", () => {
  assert.equal(deadlineAhead("Will Putin meet with Trump by September 30? Yes if they meet between June 24, 2025, and September 30, 2025.", NOW), null);
  assert.equal(deadlineAhead("Will VIVUS launch PANCREAZE by July?", NOW), "July 2027");
});

test("filings: the company in a forecast about its own act is its subject", () => {
  assert.equal(forecastSubject("Will Bristol-Myers Squibb launch CAMZYOS in Japan by 2027?"), "Bristol-Myers Squibb");
  assert.equal(forecastSubject("Will Bristol-Myers launch INREBIC by July?"), "Bristol-Myers");
  assert.equal(forecastSubject("Will Dizal Pharmaceuticals' DZD9008 trial complete by 2027?"), "Dizal Pharmaceuticals");
  assert.equal(forecastSubject("Will the FDA approve it?"), "");
});

test("fraud: the answer carries the reason, not the verdict alone", () => {
  const reason = "Fraudulent: the second use is not covered. The pass allows one, yet it is recorded twice.";
  assert.equal((served("/fraud-check", { answer: "Fraudulent: the second use is not covered.", reason }) as { answer: string }).answer, reason);
});

test("extraction: a link is read as a page, and a figure the page lacks is refused", () => {
  assert.equal(pageUrl("https://www.cpsc.gov/Recalls/x")?.hostname, "www.cpsc.gov");
  assert.equal(pageUrl("Receipt: TOTAL 83,799"), null);
  assert.equal(pageText("<html><script>var a=9;</script><p>Refund of $5 with a receipt</p></html>"), "Refund of $5 with a receipt.");
  assert.match(passages("Intro. Nothing here. The launch date was October 14, 2024.", "launch date"), /October 14, 2024/);
  assert.equal(pageAnswerFrom('{"answer":"The refund is 5 dollars with a receipt."}', "Refund of $5 with a receipt."), "The refund is 5 dollars with a receipt.");
  assert.equal(pageAnswerFrom('{"answer":"The refund is 7 dollars with a receipt."}', "Refund of $5 with a receipt."), null);
});

test("contract audit: an address is a target, source is not, and the source's switches are named", () => {
  assert.deepEqual(auditTarget("Security audit of token contract 0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82 on bsc"),
    { address: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82", chain: "bsc" });
  assert.equal(auditTarget("Audit: contract A { function f() external {} } 0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82"), null);
  const f = sourceFacts("// selfdestruct(x)\nfunction mint(address a) public onlyOwner {} mapping(address=>bool) _isBlacklisted; function setSellFee(uint v) external {}");
  assert.deepEqual(f, { mint: true, fees: true, switches: ["a blacklist"], selfdestruct: false });
});

test("guard: a public address in 192.0.0.0/16 is allowed, its two reserved blocks are not", async () => {
  const { assertPublicHost } = await import("../src/guard");
  assert.equal((await assertPublicHost("192.0.66.161")).allowed, true);
  for (const ip of ["192.0.0.8", "192.0.2.1", "192.168.1.1", "10.0.0.1", "169.254.169.254"]) assert.equal((await assertPublicHost(ip)).allowed, false, ip);
});

test("a call held to one model never spends the other two", async () => {
  const { phrase, resetPhraseState, SIDE_MODEL } = await import("../src/llm");
  const original = globalThis.fetch, key = process.env.GROQ_API_KEY, asked: string[] = [];
  process.env.GROQ_API_KEY = "test";
  globalThis.fetch = (async (_u: unknown, o?: { body?: string }) => { asked.push(JSON.parse(o!.body!).model); return new Response("", { status: 429 }); }) as typeof globalThis.fetch;
  try {
    for (let i = 0; i < 3; i++) { resetPhraseState(); assert.equal(await phrase({ system: "s", user: `u${i}`, only: SIDE_MODEL }), null); }
    assert.deepEqual([...new Set(asked)], [SIDE_MODEL]);
  } finally { globalThis.fetch = original; process.env.GROQ_API_KEY = key; resetPhraseState(); }
});

test("a date abbreviated with a full stop is not cut from its sentence", () => {
  assert.match(passages("Intro. Nothing. It was due. The launch was Oct. 14, 2024 from Florida.", "launch date"), /Oct\. 14, 2024/);
});
