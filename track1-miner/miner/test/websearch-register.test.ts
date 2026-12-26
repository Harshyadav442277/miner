import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalLead, webSearch } from "../src/websearch";
import { scoredFields } from "../src/intent-fields";
import { openGate } from "./licence-fixtures";

openGate("google-news");

const GLAND = { application_number: "ANDA220918", sponsor_name: "GLAND", submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20261217" }],
  products: [{ brand_name: "DIFELIKEFALIN ACETATE", marketing_status: "Prescription", active_ingredients: [{ name: "DIFELIKEFALIN ACETATE" }] }] };
const RSS = `<rss><channel><item><title>Acme Robotics opens a factory in Ohio - Reuters</title><link>https://news.google.com/x</link><pubDate>${new Date(Date.now() - 86_400_000).toUTCString()}</pubDate></item></channel></rss>`;

/** Google News answers `news[i]` on its i-th read, the last one repeating; the FDA answers `apps`. */
async function withWeb(news: number[], apps: unknown[], run: (reads: () => number) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const host = new URL(String(input)).hostname;
    if (host === "news.google.com") { const s = news[Math.min(n++, news.length - 1)]!; return new Response(s === 200 ? RSS : "", { status: s }); }
    if (host === "api.fda.gov") return apps.length ? new Response(JSON.stringify({ results: apps })) : new Response("{}", { status: 404 });
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  try { await run(() => n); } finally { globalThis.fetch = real; }
}

test("an approval question is answered from the FDA's register, even while the news index refuses", async () => {
  await withWeb([503], [GLAND], async () => {
    const r = await webSearch("Will GLAND's difelikefalin acetate be approved?");
    assert.equal(r.verdict, "answered");
    assert.equal(r.error, undefined);
    assert.match(r.reason, /^DIFELIKEFALIN ACETATE by GLAND already has FDA approval: application ANDA220918 was approved on 17 December 2026/);
    assert.doesNotMatch(r.reason, /another company/);
    assert.match(r.sources[0]!, /accessdata\.fda\.gov.*ApplNo=220918/);
    const f = scoredFields("/web-search", r) as { brief: string };
    assert.equal(f.brief, "DIFELIKEFALIN ACETATE by GLAND was FDA-approved on 17 December 2026.");
  });
});

test("another company's product is named as such, and an approval is not called a launch", () => {
  const a = { brand: "ZITUVIMET XR", sponsor: "ZYDUS LIFESCIENCES", application: "NDA216778", date: "2024-07-18", status: "Prescription", url: "u" };
  assert.match(approvalLead(a, "Will Lupin's SITAGLIPTIN AND METFORMIN approved?").reason, /does not show whether another company's version will be approved/);
  assert.match(approvalLead(a, "Will Zydus launch Zituvimet XR?").reason, /register\. An approval date is not a launch date\.$/);
});

test("a quick news refusal is asked once more; two refusals are still an outage", async () => {
  await withWeb([503, 200], [], async (reads) => {
    const r = await webSearch("Acme Robotics factory news");
    assert.equal(r.verdict, "answered");
    assert.match(r.reason, /^"Acme Robotics opens a factory in Ohio" \(Reuters, /);
    assert.equal(reads(), 2);
  });
  await withWeb([503], [], async (reads) => {
    assert.equal((await webSearch("Acme Robotics factory news")).error, "upstream_unavailable");
    assert.equal(reads(), 2);
  });
});

test("a sum asked of web search is computed", async () => {
  await withWeb([503], [], async (reads) => {
    assert.equal((await webSearch("What is 2+2?")).reason, "2 + 2 is 4.");
    assert.equal(reads(), 0);
  });
});
