/** Requests that carried every required parameter and came back with the scored field empty (archive, 2026-12-31 to 2027-01-02). */
import test from "node:test";
import assert from "node:assert/strict";
import { classifyText } from "../src/classify";
import { declaredLabels } from "../src/classify-parse";
import { fraudCheck, parseFraudReading } from "../src/fraud-model";
import { getForecast } from "../src/forecast";
import { logParam, valueKind } from "../src/handler";
import { phrase, resetPhraseState } from "../src/llm";
import { securityReview } from "../src/securityreview";
import { advisoryId, githubRepo, ownPackage } from "../src/security-target";
import { askedSwap } from "../src/swap-ask";

type Stub = (url: string, body: string) => Response | Promise<Response>;
const json = (v: unknown, status = 200): Response => new Response(JSON.stringify(v), { status });
const reply = (content: string): Response => json({ choices: [{ message: { content } }] });

async function stubbed<T>(stub: Stub, run: () => Promise<T>, env: Record<string, string> = {}): Promise<T> {
  const real = globalThis.fetch, before = { ...process.env };
  Object.assign(process.env, { GROQ_API_KEY: "test-key-not-real" }, env);
  resetPhraseState();
  globalThis.fetch = (async (u: string | URL, init?: { body?: string }) => stub(String(u), String(init?.body ?? ""))) as unknown as typeof fetch;
  try { return await run(); } finally {
    globalThis.fetch = real;
    for (const k of ["GROQ_API_KEY", "LLM_POLISH", ...Object.keys(env)]) { if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; }
    resetPhraseState();
  }
}

test("a declared category list is split on its own separator", () => {
  assert.deepEqual(declaredLabels("sports | politics | tech"), ["sports", "politics", "tech"]);
  assert.deepEqual(declaredLabels('["sports","politics"]'), ["sports", "politics"]);
  assert.deepEqual(declaredLabels("World, Sports, Business, Sci/Tech"), ["World", "Sports", "Business", "Sci/Tech"]);
  assert.deepEqual(declaredLabels("billing, technical or account"), ["billing", "technical", "account"]);
  assert.deepEqual(declaredLabels("billing, technical, and account"), ["billing", "technical", "account"]);
  assert.deepEqual(declaredLabels("spam or not spam"), ["spam", "not spam"]);
  assert.deepEqual(declaredLabels("urgent: needs action today; routine: can wait"), ["urgent", "routine"]);
  assert.deepEqual(declaredLabels("sports"), ["sports"]);
  assert.deepEqual(declaredLabels(""), []);
});

test("a classification is never refused its model for want of a daily count", async () => {
  const r = await stubbed((u) => (u.includes("api.groq.com") ? reply("business|The passage reports quarterly revenue and cloud demand.") : json([])),
    () => classifyText("", "Quarterly revenue rose 12% on strong cloud demand", "business, sports, politics"), { LLM_POLISH: "" });
  assert.equal(r.verdict, "classified");
  assert.equal(r.label, "business");
});

test("a short label call asks Cloudflare first and Groq when it fails", async () => {
  const env = { CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_AI_TOKEN: "cf-test" };
  const first: string[] = [];
  assert.equal(await stubbed((u) => { first.push(new URL(u).host); return reply("Fine."); }, () => phrase({ system: "s", user: "u1", label: true }), env), "Fine.");
  assert.deepEqual(first, ["api.cloudflare.com"]);
  const both: string[] = [];
  assert.equal(await stubbed((u) => { both.push(new URL(u).host); return u.includes("cloudflare") ? json({}, 429) : reply("Fine."); },
    () => phrase({ system: "s", user: "u2", label: true }), env), "Fine.");
  assert.deepEqual(both, ["api.cloudflare.com", "api.groq.com"]);
});

test("without a model, a weak word match still chooses no category", async () => {
  const r = await stubbed((u) => (u.includes("api.groq.com") ? json({}, 429) : json([])), () => classifyText("", "Quarterly numbers were published", "business, sports"));
  assert.equal(r.label, null);
});

const STRUCTURING = "Three $9,900 cash deposits at different branches on the same day";

test("a fraud signal must quote the subject, and a grade needs one", () => {
  const raw = (quote: string): string => JSON.stringify({ grade: "high", pattern: "cash structuring", signals: [{ quote, why: "just under a reporting limit" }], check: "Ask for the source of the cash" });
  assert.equal(parseFraudReading(raw("$9,900 cash deposits"), STRUCTURING)?.signals.length, 1);
  assert.equal(parseFraudReading(raw("offshore shell company"), STRUCTURING), null);
  assert.equal(parseFraudReading("not json", STRUCTURING), null);
});

test("a described event with no address or link is graded; a bare name is inconclusive; an outage stays ungraded", async () => {
  const good = JSON.stringify({ grade: "elevated", pattern: "cash structuring", signals: [{ quote: "$9,900 cash deposits at different branches", why: "amounts sit just under a reporting limit" }], check: "Ask where the cash came from" });
  const graded = await stubbed(() => reply(good), () => fraudCheck(`${STRUCTURING} ${STRUCTURING}`, STRUCTURING));
  assert.equal(graded.verdict, "elevated_risk");
  assert.match(graded.reason, /cash structuring/);
  const name = await stubbed(() => { throw new Error("no call expected"); }, () => fraudCheck("John Smith John Smith", "John Smith"));
  assert.equal(name.error, "insufficient_evidence");
  assert.equal(name.subject, "John Smith");
  const down = await stubbed(() => json({}, 429), () => fraudCheck(`${STRUCTURING} ${STRUCTURING}`, STRUCTURING));
  assert.equal(down.verdict, "unknown");
});

test("an advisory id or its page is an advisory, not a repository", () => {
  for (const t of ["GHSA-JF85-cpcp-j695", "https://github.com/advisories/GHSA-jf85-cpcp-j695", "https://github.com/lodash/lodash/security/advisories/GHSA-jf85-cpcp-j695", "https://osv.dev/vulnerability/GHSA-jf85-cpcp-j695"]) assert.equal(advisoryId(t), "GHSA-jf85-cpcp-j695", t);
  assert.equal(advisoryId("https://nvd.nist.gov/vuln/detail/CVE-2021-44228"), "CVE-2021-44228");
  assert.equal(advisoryId("is CVE-2021-44228 fixed in 2.17?"), null);
  assert.deepEqual(githubRepo("https://github.com/expressjs/express.git"), { owner: "expressjs", repo: "express" });
  assert.equal(githubRepo("https://github.com/advisories/GHSA-jf85-cpcp-j695"), null);
});

test("a repository is matched only to a package of its own name, the one with more releases", () => {
  const v = (system: string, name: string, n: number): Array<{ versionKey: { system: string; name: string } }> => Array.from({ length: n }, () => ({ versionKey: { system, name } }));
  assert.deepEqual(ownPackage("django", [...v("NPM", "django", 2), ...v("PYPI", "django", 9), ...v("PYPI", "django-patch", 30)]), { ecosystem: "PyPI", name: "django" });
  assert.equal(ownPackage("dotfiles", v("NPM", "lodash", 4)), null);
});

test("an advisory link answers with its record", async () => {
  const r = await stubbed((u) => (u.includes("/vulns/GHSA-jf85-cpcp-j695") ? json({ id: "GHSA-jf85-cpcp-j695", aliases: ["CVE-2019-10744"], summary: "Prototype Pollution in lodash", database_specific: { severity: "CRITICAL" },
    affected: [{ package: { name: "lodash" }, ranges: [{ type: "SEMVER", events: [{ fixed: "4.17.12" }] }] }] }) : json({}, 404)), () => securityReview("", "https://github.com/advisories/GHSA-jf85-cpcp-j695"));
  assert.equal(r.verdict, "Insecure");
  assert.equal(r.vulnerability_count, 1);
  assert.match(r.summary!, /CVE-2019-10744.*lodash.*4\.17\.12/);
});

test("a contract address is read from its verified source, and an unverified one is not judged", async () => {
  const at = "0x6982508145454Ce325dDbE47a25d4ec3d2311933", none = `0x${"0".repeat(64)}`;
  const read = (src: Response): Stub => (u) => (u.includes("sourcify.dev") ? src.clone() : json({ result: none }));
  const r = await stubbed(read(json({ sources: { a: { content: "contract T { mapping(address=>bool) public blacklist; function mint(address a) external {} }" } }, compilation: { name: "T" } })), () => securityReview("", at));
  assert.equal(r.target_kind, "contract");
  assert.equal(r.vulnerability_count, 2);
  assert.notEqual(r.verdict, "Insecure", "an owner power is not a flaw by itself");
  const bad = await stubbed(read(json({}, 404)), () => securityReview("", at));
  assert.equal(bad.error, "source_not_verified");
  assert.equal(bad.vulnerability_count, null);
});

test("a pair sent as a sentence is read, and more major tokens are quoted", () => {
  const ask = (pair: string): ReturnType<typeof askedSwap> => askedSwap("", pair, "", "", "", "");
  assert.deepEqual(ask("10 ETH to USDC on Arbitrum"), { chain: "arbitrum", from: "WETH", to: "USDC", amount: "10", amountStated: true });
  assert.deepEqual(ask("PEPE/ETH"), { chain: "ethereum", from: "PEPE", to: "WETH", amount: "1", amountStated: false });
  assert.deepEqual(ask("ETH/USDC"), { chain: "ethereum", from: "WETH", to: "USDC", amount: "1", amountStated: false });
  assert.match((ask("SOL/USDC") as { problem: string }).problem, /^SOL is not/);
});

test("the log says what kind of value came, never the value", () => {
  assert.equal(valueKind("0x6982508145454Ce325dDbE47a25d4ec3d2311933"), "address");
  assert.equal(valueKind("https://github.com/a/b"), "repo-url");
  assert.equal(valueKind("lodash@4.17.15"), "package");
  assert.equal(valueKind("John Smith"), "prose-short");
  assert.equal(valueKind("Forecast for Paris on December 20, 2026"), "prose-short+date");
  assert.equal(logParam("subject", "John Smith of 4 High Street"), "subject~prose-short");
  assert.equal(logParam("categories", "billing, technical"), "categories=billing_ technical");
  assert.equal(logParam("categories", "please tell me which of these things my letter is about"), "categories=TEXT");
  assert.equal(logParam("name", "John Smith"), "name");
});

test("a day no forecast reaches gives the window from now and says so", async () => {
  const now = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  const timeseries = Array.from({ length: 60 }, (_, i) => ({ time: new Date(now + i * 3_600_000).toISOString().replace(".000", ""), data: { instant: { details: { air_temperature: 5 + (i % 4), wind_speed: 2 } },
    next_1_hours: { summary: { symbol_code: "cloudy" }, details: { precipitation_amount: 0 } } } }));
  const r = await stubbed((u) => (u.includes("api.met.no") ? json({ properties: { timeseries } }) : json([{ lat: "48.85", lon: "2.35", display_name: "Paris, France", name: "Paris", importance: 0.9, class: "place", type: "city", addresstype: "city", address: { city: "Paris", country: "France" } }])),
    () => getForecast("High and low for Paris on December 20, 2026", 24, undefined, null, "Paris"));
  assert.equal(r.temp_max_c, 8);
  assert.equal(r.coverage_complete, false);
  assert.match(r.reason, /^No forecast covers 2026-12-20: that day is past\./);
});
