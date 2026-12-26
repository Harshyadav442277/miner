// Fixtures for wrong or partial first sentences seen on production on 2026-12-26.
import { test } from "node:test";
import assert from "node:assert/strict";
import { keyRates, rateAnswer, referenceRate } from "../src/web-records";
import { forQuestion } from "../src/cve-question";
import type { CveResult } from "../src/cve";
import { macroIndicators } from "../src/macro";
import { withOfficialAlerts } from "../src/alertcheck";
import type { StormResult } from "../src/storm";
import { withParties } from "../src/onchain";
import { findPapers, searchTopic } from "../src/papers";
import { leadSentence } from "../src/envelope";
import { rightSense } from "../src/websearch";

const real = globalThis.fetch;
function serve(t: import("node:test").TestContext, route: (u: string) => unknown): void {
  globalThis.fetch = (async (input: unknown) => {
    const body = route(String(input));
    if (body === undefined) return new Response("{}", { status: 404 });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  t.after(() => { globalThis.fetch = real; });
}

const tr = (y: string, d: string, dfr: string, mro: string) => `<tr><td class="number"><strong>${y}</strong></td>\n<td class="number">${d}</td><td class="number">${dfr}</td><td class="number">${mro}</td><td class="number">-</td><td class="number">3.15</td></tr>`;
const PAGE = `<table><thead><tr><th>Date</th></tr></thead><tbody>${tr("2026", "23 Dec.", "2.75", "2.90")}${tr("2026", "16 Sep.", "2.50", "2.65")}${tr("2026", "17 Jun.", "2.25", "2.40")}</tbody></table>`;

test("the ECB rate and the date it changed are read from the publisher's page when the data API does not answer", async (t) => {
  assert.deepEqual(keyRates(PAGE)?.[0], { date: "2026-12-23", dfr: 2.75, mro: 2.9 });
  assert.equal(keyRates("<p>moved</p>"), null);
  serve(t, (u) => u.startsWith("https://www.ecb.europa.eu/") ? PAGE : undefined);
  const a = await rateAnswer("EA", "2026-12-24");
  assert.match(a!.text, /^On 24 December 2026 the ECB deposit facility rate was 2\.75%, raised from 2\.50% with effect from 23 December 2026\./);
  // The day before the change took effect has the earlier rate.
  const before = await rateAnswer("EA", "2026-12-22");
  assert.match(before!.text, /was 2\.50%, raised from 2\.25% with effect from 16 September 2026\./);
});

const cve = (over: Partial<CveResult>, id: string, score: string): CveResult => ({
  cve_id: id, verdict: "high", severity: "HIGH", cvss_score: Number(score), cvss_version: "3.1", scored_by: "NVD", affected_product: "tukaani xz",
  affected_versions: "5.6.0 and 5.6.1", confidence: 0.97, checked_at: "2026-12-26T00:00:00Z",
  reason: `${id} is rated HIGH with a CVSS 3.1 base score of ${score}, assigned by NVD. It affects tukaani xz 5.6.0 and 5.6.1. Malicious code was found.`, ...over,
} as CveResult);

test("a CVE question that asks for the score is answered with it first", () => {
  const xz = forQuestion(cve({}, "CVE-2024-3094", "10.0"), "What CVSS version 3.1 base score does NVD give CVE-2024-3094, the backdoor found in xz utils?");
  assert.match(leadSentence(xz.reason), /base score of 10\.0/);
  const kev = forQuestion(cve({ known_exploited: true, cisa_kev_added: "2023-09-13" }, "CVE-2023-4863", "8.8"), "What is the CVSS base score of CVE-2023-4863 and is it exploited?");
  assert.match(leadSentence(kev.reason), /base score of 8\.8.*; yes: CVE-2023-4863 is in CISA's Known Exploited/);
  // Without a score in the question the asked fact still leads alone.
  assert.match(leadSentence(forQuestion(cve({}, "CVE-2024-3094", "10.0"), "Which versions does CVE-2024-3094 affect?").reason), /^CVE-2024-3094 affects tukaani xz 5\.6\.0 and 5\.6\.1\./);
});

test("two statistics asked together are both in the first sentence", async (t) => {
  serve(t, (u) => u.includes("SL.UEM") ? [{ page: 1 }, [{ date: "2023", value: 3.668 }]] : u.includes("NY.GDP.MKTP.KD.ZG") ? [{ page: 1 }, [{ date: "2023", value: 3.4792 }]] : undefined);
  const r = await macroIndicators("What was Australia's GDP growth or unemployment rate in 2023 according to World Bank Open Data?");
  assert.match(leadSentence(r.reason), /3\.668%.*; real GDP growth in Australia was 3\.479%/);
});

const storm = (location: string): StormResult => ({ location, verdict: "none", risk_score: 0.11, reason: "No storm conditions are forecast for Tulsa right now. Overall risk: 0.11 on a scale of 0 to 1, graded none." } as StormResult);

test("an empty National Weather Service feed at a US point is stated, and nothing is claimed elsewhere", () => {
  const us = withOfficialAlerts(storm("Tulsa, Oklahoma, United States"), []);
  assert.match(leadSentence(us.reason), /^No active U\.S\. National Weather Service alert is listed for Tulsa, Oklahoma, United States; no storm conditions are forecast/);
  assert.equal(withOfficialAlerts(storm("Tokyo, Japan"), []).reason, storm("Tokyo, Japan").reason);
  assert.equal(withOfficialAlerts(storm("Tulsa, Oklahoma, United States"), null).reason, storm("x").reason);
});

test("a transaction's parties join the first sentence when asked for", () => {
  const r = { reason: "Transaction 0xab on ethereum succeeded in block 5. It moved 0 ETH from 0x11 to 0x22. It has 3 confirmations." };
  assert.match(leadSentence(withParties(r, "Give the transaction sender and recipient.").reason), /from 0x11 to 0x22\.$/);
  assert.equal(withParties(r, "Did it succeed?").reason, r.reason);
});

test("an instruction about the answer is not searched as part of the subject", () => {
  assert.equal(searchTopic("Reversible multi-agent reasoning for multi-hop QA, EMNLP 2025. Give the title and DOI."), "Reversible multi-agent reasoning for multi-hop QA, EMNLP 2025");
});

test("a company suffix with full stops does not end the first sentence", () => {
  assert.equal(leadSentence("ASML Holding N.V. (ASML) last traded at 1,365.01 USD. More."), "ASML Holding N.V. (ASML) last traded at 1,365.01 USD.");
  assert.equal(leadSentence("Enel S.p.A. Reports were filed. More."), "Enel S.p.A. Reports were filed.");
});

test("a DOI that was asked for is in the answer", async (t) => {
  serve(t, (u) => u.includes("api.openalex.org") ? { results: [{ title: "Deep Residual Learning for Image Recognition", publication_year: 2016, cited_by_count: 3,
    doi: "https://doi.org/10.1109/cvpr.2016.90", authorships: [{ author: { display_name: "Kaiming He" } }] }] } : undefined);
  const r = await findPapers("Find the paper titled 'Deep Residual Learning for Image Recognition' and give its DOI and first author.");
  assert.match(leadSentence(r.reason), /Kaiming He.*DOI 10\.1109\/cvpr\.2016\.90/);
});

test("the ECB reference rate is read from the publisher's 90-day file", async (t) => {
  const day = (d: string, usd: string) => `<Cube time="${d}"><Cube currency="USD" rate="${usd}"/><Cube currency="JPY" rate="173.00"/></Cube>`;
  serve(t, (u) => u.endsWith("eurofxref-hist-90d.xml") ? `<Envelope><Cube>${day("2026-12-17", "1.0650")}${day("2026-12-16", "1.0704")}</Cube></Envelope>` : undefined);
  const a = await referenceRate("What was the European Central Bank euro foreign exchange reference rate for the US dollar on 16 December 2026?", new Date("2026-12-26T00:00:00Z"));
  assert.match(a!.text, /on 16 December 2026 was 1\.0704: 1 euro = 1\.0704 USD/);
});

test("a versioned software name is not described by the article of another thing with that name", () => {
  const gem = "Ruby is a pinkish-red to blood-red-colored gemstone, a variety of the mineral corundum.";
  assert.equal(rightSense("Will Ruby 4.1.0 adoption exceed 50%?", "Ruby", gem), null);
  assert.equal(rightSense("What is Ruby worth?", "Ruby", gem), gem);
  const lang = "Ruby is an interpreted, high-level programming language.";
  assert.equal(rightSense("Will Ruby 4.1.0 adoption exceed 50%?", "Ruby", lang), lang);
});
