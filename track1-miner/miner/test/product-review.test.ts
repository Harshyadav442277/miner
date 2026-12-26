import { test } from "node:test";
import assert from "node:assert/strict";
import { productsIn } from "../src/product-review";
import { parsePackages, securityReview } from "../src/securityreview";

test("a product and its version are read from ordinary wording", () => {
  assert.deepEqual(productsIn("OpenSSL 1.0.1f (Heartbleed era)"), [{ name: "OpenSSL", cpe: "openssl:openssl", version: "1.0.1f" }]);
  assert.deepEqual(productsIn("xz-utils 5.6.0 release tarball").map((p) => p.cpe + p.version), ["tukaani:xz5.6.0"]);
  assert.deepEqual(productsIn("its remote-access appliance runs Apache Log4j 2.14.1 and OpenSSL 3.0.6").map((p) => `${p.name} ${p.version}`), ["OpenSSL 3.0.6", "Apache Log4j 2.14.1"]);
  assert.deepEqual(productsIn("Is OpenSSL safe?"), [], "no version, nothing to look up");
  assert.equal(parsePackages("Apache Log4j log4j-core 2.14.1").length, 1, "a Maven package still goes to OSV");
});

const cve = (id: string, base: number, kev = false) => ({ cve: { id, ...(kev ? { cisaExploitAdd: "2022-05-04" } : {}), descriptions: [{ lang: "en", value: `${id} text.` }], metrics: { cvssMetricV31: [{ type: "Primary", cvssData: { baseScore: base } }] } } });
async function nvd(reply: (u: URL) => Response, run: (asked: URL[]) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  const asked: URL[] = [];
  globalThis.fetch = (async (u: string | URL) => { const x = new URL(String(u)); if (x.host !== "services.nvd.nist.gov") return new Response("", { status: 503 }); asked.push(x); return reply(x); }) as typeof fetch;
  try { await run(asked); } finally { globalThis.fetch = real; }
}

test("the version's own CVEs answer, the exploited one first and all of them counted", async () => {
  await nvd((u) => Response.json(u.searchParams.has("hasKev") ? { totalResults: 1, vulnerabilities: [cve("CVE-2014-0160", 7.5, true)] }
    : u.searchParams.has("cvssV3Severity") ? { totalResults: 1, vulnerabilities: [cve("CVE-2016-2108", 9.8)] } : { totalResults: 74, vulnerabilities: [cve("CVE-2014-0160", 7.5, true)] }), async (asked) => {
    const r = await securityReview("", "OpenSSL 1.0.1f (Heartbleed era)");
    assert.deepEqual([r.verdict, r.vulnerability_count, r.issues], ["Insecure", 74, ["CVE-2014-0160", "CVE-2016-2108"]]);
    assert.match(r.summary!, /^Insecure: NVD lists 74 known vulnerabilities affecting OpenSSL 1\.0\.1f, led by CVE-2014-0160 \(high\)\. CISA lists CVE-2014-0160 as exploited/);
    assert.equal(asked[0]!.searchParams.get("cpeName"), "cpe:2.3:a:openssl:openssl:1.0.1f:*:*:*:*:*:*:*");
    assert.equal(asked.length, 3);
  });
});

test("nothing listed, or no answer, is never called secure", async () => {
  await nvd(() => Response.json({ totalResults: 0, vulnerabilities: [] }), async () => { assert.notEqual((await securityReview("", "OpenSSL 9.9.9")).verdict, "Secure"); });
  await nvd(() => new Response("", { status: 503 }), async () => { assert.notEqual((await securityReview("", "OpenSSL 1.0.1f")).verdict, "Secure"); });
});
