import { test } from "node:test";
import assert from "node:assert/strict";
import { requestedLists, withCoverage, type SanctionsResult } from "../src/sanctions";
import { sanctionsIntentFields, scoredFields } from "../src/intent-fields";
import { amendmentComparison, filingAsk } from "../src/filings";
import { classify, type Evidence } from "../src/urlscan";
import { listing } from "../src/urlsafe";
import { nextBaseFee } from "../src/gas";
import { reconcileSupply } from "../src/supply-window";
import { verifyTokenSupply } from "../src/token-supply";

test("EIP-1559 base fee uses exact integers, handles minimum changes and invalid headers", () => {
  assert.equal(nextBaseFee(1000n, 50n, 100n), 1000n);
  assert.equal(nextBaseFee(1000n, 100n, 100n), 1125n);
  assert.equal(nextBaseFee(1000n, 0n, 100n), 875n);
  assert.equal(nextBaseFee(1n, 51n, 100n), 2n);
  assert.equal(nextBaseFee(1n, 0n, 0n), null);
  assert.equal(nextBaseFee(1n, 101n, 100n), null);
});

test("supply uses exact raw amounts and excludes transfers to nonzero burn addresses", async () => {
  const token = "0x" + "a".repeat(40);
  const word = (n: bigint) => "0x" + n.toString(16).padStart(64, "0");
  const transfer = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const log = { address: token, blockHash: word(9n), blockNumber: "0xc", logIndex: "0x0",
    topics: [transfer, word(0n), word(5n)], data: word(10n) };
  const dead = { ...log, logIndex: "0x1", topics: [transfer, word(5n), word(0xdeadn)] };
  const start = 10n ** 25n;
  const run = (events: unknown[]) => reconcileSupply(word(start), word(start + 10n), events, token, 10, 12);
  assert.equal(run([log, dead])?.reconciled, true);
  assert.equal(run([dead])?.reconciled, false);
  assert.equal(run([log, log]), null);
  assert.equal(run([{ ...log, removed: true }]), null);
  assert.equal(run([{ ...log, blockNumber: "0xa" }]), null);
  assert.equal((await verifyTokenSupply("on Ethereum between blocks 111 and 10", token)).error, "invalid_supply_window");
});

const result: SanctionsResult = {
  subject: "Example Widgets Limited", subject_type: "entity", dob_year: null, verdict: "no_match",
  confidence: 0.85, reason: "No match", matches: [], closest: null, lists_not_checked: ["EU Financial Sanctions Consolidated List"],
  lists_checked: requestedLists("OFAC, UN and UK").map(list => ({ list, published: "2026-12-17", entries: 150 })),
};
test("missing archive access and rate limits never become zero supply or empty events", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async url => new Response("", { status: String(url).includes("publicnode") ? 403 : 429 });
  const r = await verifyTokenSupply("Ethereum total supply between blocks 10 and 12", "0x" + "a".repeat(40));
  assert.equal(r.verdict, "unknown");
  assert.equal(r.window, undefined);
  assert.equal(r.total_supply_raw, null);
  assert.deepEqual(r.providers.map(p => p.error), ["access_denied", "rate_limited"]);
});

test("a skipped EU list cannot yield a negative clearance in any scored field", () => {
  const wanted = requestedLists("Screen Example Widgets Limited against OFAC, EU, UK and UN sanctions lists");
  assert.equal(wanted.length, 5);
  const r = sanctionsIntentFields(withCoverage(result, wanted));
  assert.deepEqual([r.matched, r.verdict, r.confidence, r.match_score], [null, "unknown", 0, null]);
  assert.match(r.reason, /EU Financial/);
  assert.equal(withCoverage({ ...result, verdict: "match" }, wanted).verdict, "match");
  assert.equal(withCoverage(result, requestedLists("against UN")).verdict, "no_match");
});
test("specific lists, non-SDN and names are distinguished", () => {
  assert.deepEqual(requestedLists("Screen Kim Jong Un against OFAC SDN"), ["OFAC SDN"]);
  assert.deepEqual(requestedLists("OFAC non-SDN"), ["OFAC Consolidated (non-SDN)"]);
  assert.deepEqual(requestedLists("all supported lists").length, 5);
  assert.equal(withCoverage({ ...result, subject_type: "wallet" }, requestedLists("UK")).verdict, "unknown");
});

const original = { form: "10-K", filed: "2026-03-02", accepted: null, accession: "original", period: "2025-12-31", items: [], url: "https://example.org/report" };
const amended = { ...original, form: "10-K/A", filed: "2026-03-03", accession: "amendment" };
const first = { start: "2025-01-01", end: "2025-12-31", val: 100, accn: "original" };
const second = { ...first, val: 98, accn: "amendment" };
test("amendment comparison requires an unambiguous matching original and tagged periods", () => {
  assert.equal(filingAsk("Latest 10-K/A for Example", "Example").form, "10-K/A");
  const facts = { Revenues: [first, second], NetIncomeLoss: [first] };
  const r = amendmentComparison(amended, [original, amended], facts);
  assert.deepEqual(r?.changes, [{ field: "revenue", original_usd: 100, amended_usd: 98, delta_usd: -2 }]);
  assert.equal(amendmentComparison(amended, [original, { ...original, accession: "another" }], facts), null);
  assert.equal(amendmentComparison(amended, [{ ...original, period: "2024-12-31" }], facts), null);
  assert.deepEqual(amendmentComparison(amended, [original], { Revenues: [first, { ...second, start: "2025-10-01" }] })?.changes, []);
  assert.deepEqual(amendmentComparison(amended, [original], {})?.changes, []);
});

const start = new URL("https://example.org/");
const dns = { status: 0, ips: ["192.0.2.2"], censored: false };
const clean = { cloudflare: "passed", quad9: "passed", markers: [] } as const;
const route: Evidence = { url: start, open: dns, security: dns, tls: null, quad9: "passed",
  hops: [{ url: start.href, status: 301 }, { url: "https://example.net/", status: 200 }] };
test("redirects need positive coverage from both DNS services for each host", () => {
  assert.equal(classify(route).verdict, "unknown");
  for (const quad9 of ["passed", "unavailable", "blocked"] as const) {
    const destinations: Evidence["destinations"] = new Map([["example.net", { ...clean, quad9, markers: [] }]]);
    const r = classify({ ...route, destinations });
    assert.equal(scoredFields("/url-scan", r).safe, quad9 === "passed" ? true : quad9 === "blocked" ? false : null);
    if (quad9 === "blocked") {
      assert.equal(listing(r).listed, false);
      assert.match(listing(r).reason, /blocked.*example.net/);
      assert.equal(scoredFields("/url-reputation", listing(r)).verdict, "Malicious");
    }
  }
});
