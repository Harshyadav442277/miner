import { scoredFields } from "../src/intent-fields";
import { listing } from "../src/urlsafe";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  certificateOnly, classify, extractUrl, lookalikeMarkers, notAUrl, registrable, scanUrl, type Evidence,
} from "../src/urlscan";

test("a URL is read from inside a routed question, trailing punctuation dropped", () => {
  assert.equal(extractUrl("Scan the URL http://amaz0n-login.ru for malware or phishing.")?.href, "http://amaz0n-login.ru/");
  assert.equal(extractUrl("Is this URL safe to click: https://example.com/offer?")?.href, "https://example.com/offer");
  // A bare host is read as https.
  assert.equal(extractUrl("Is www.powermapper.com a known scam?")?.hostname, "www.powermapper.com");
  // Non-matches: no host, a file name, an ENS name.
  assert.equal(extractUrl("website safety check"), null);
  assert.equal(extractUrl("open report.pdf now"), null);
  assert.equal(extractUrl("is vitalik.eth safe"), null);
});

test("an identifier that is not a URL is named, and plain words are not", () => {
  assert.match(notAUrl("Scan and judge this URL safe or unsafe: CVE-2021-44228") ?? "", /CVE-2021-44228 is a vulnerability identifier/);
  assert.match(notAUrl("is 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 safe") ?? "", /blockchain address/);
  assert.equal(notAUrl("is this real"), null);
});

test("the registrable domain handles country second-level suffixes", () => {
  assert.equal(registrable("blog.researchpal.co"), "researchpal.co");
  assert.equal(registrable("www.amazon.co.uk"), "amazon.co.uk");
  assert.equal(registrable("a.b.example.com"), "example.com");
});

test("lookalike markers fire on impersonation and stay silent on the brand's own domains", () => {
  const m = (u: string): string[] => lookalikeMarkers(new URL(u));
  assert.match(m("https://paypal-login-verify-account.xyz/signin")[0] ?? "", /name paypal/);
  assert.match(m("http://amaz0n-login.ru")[0] ?? "", /name amazon on amaz0n-login\.ru, which is not a known amazon domain/);
  assert.match(m("https://binance-security-update.co/verify")[0] ?? "", /name binance/);
  // A brand glued to a phishing bait word is still flagged.
  assert.match(m("https://securepaypal.com/")[0] ?? "", /name paypal/);
  assert.match(m("https://paypallogin.net/")[0] ?? "", /name paypal/);
  // Verifier repro 2026-09-13: domains the brands themselves operate are not impersonation.
  for (const own of [
    "https://googleusercontent.com/", "https://s3.amazonaws.com/bucket/file", "https://storage.googleapis.com/x",
    "https://www.paypalobjects.com/x", "https://www.googletagmanager.com/gtm.js", "https://www.facebookmail.com/",
  ]) assert.deepEqual(m(own), [], own);
  assert.match(m("http://185.12.4.9/login")[0] ?? "", /bare IP address/);
  assert.match(m("https://xn--pypal-4ve.com")[0] ?? "", /punycode/);
  // Non-matches: the brand's own domains, and words that merely contain a brand.
  assert.deepEqual(m("https://www.google.com/maps/place/Seattle"), []);
  assert.deepEqual(m("https://www.amazon.co.uk/"), []);
  assert.deepEqual(m("https://purchase.example.com/"), []);
  assert.deepEqual(m("https://pineapple.com/"), []);
});

const base = (over: Partial<Evidence>): Evidence => ({
  url: new URL("https://example.com/"),
  security: { status: 0, ips: ["93.184.215.14"], censored: false },
  open: { status: 0, ips: ["93.184.215.14"], censored: false },
  hops: [{ url: over.url?.href ?? "https://example.com/", status: 200 }],
  tls: null,
  quad9: "passed",
  ...over,
});

test("a filtering-resolver block is unsafe, with the comparison that proves it", () => {
  const r = classify(base({
    url: new URL("http://malware.testcategory.com/download"),
    security: { status: 0, ips: ["0.0.0.0"], censored: true },
    open: { status: 0, ips: ["104.18.4.35"], censored: false },
  }));
  assert.equal(r.verdict, "unsafe");
  assert.match(r.reason, /^No, .* is unsafe/);
  assert.match(r.reason, /0\.0\.0\.0 while an unfiltered resolver returns 104\.18\.4\.35/);
});

test("both threat sources down is an outage, never a verdict", () => {
  const r = classify(base({ security: "unavailable", quad9: "unavailable" }));
  assert.equal(r.verdict, "unknown");
  assert.equal(r.error, "upstream_unavailable");
  assert.doesNotMatch(r.reason, /appears safe/);
});

test("one threat source down is never a safe verdict", () => {
  // Verifier repro 2026-09-13: security resolver down, the other list up, Cloudflare's own test domain.
  const r = classify(base({ url: new URL("http://malware.testcategory.com/"), security: "unavailable" }));
  assert.equal(r.verdict, "unknown");
  assert.equal(r.error, "upstream_unavailable");
  assert.doesNotMatch(r.reason, /appears safe|^Yes/);
  // G210: with URLhaus gone, Quad9 is the second list, so its silence is an unknown too.
  const lists = classify(base({ quad9: "unavailable" }));
  assert.equal(lists.verdict, "unknown");
  assert.match(lists.reason, /Quad9's threat-blocking resolver did not answer/);
  // A 0.0.0.0 filter answer with no unfiltered answer to compare is not a pass either.
  const bare = classify(base({ security: { status: 0, ips: ["0.0.0.0"], censored: false }, open: "unavailable" }));
  assert.equal(bare.verdict, "unknown");
  assert.equal(bare.checks?.cloudflare_filter, "ambiguous");
  assert.deepEqual(bare.flagged_by, []);
  // Evidence that did arrive still counts: a listing is unsafe with the other resolver down.
  assert.equal(classify(base({ security: "unavailable", quad9: "blocked" })).verdict, "unsafe");
});

test("a literal IP is not described as passing a resolver it was never sent to", () => {
  const r = classify(base({ url: new URL("http://185.12.4.9/login"), security: null, open: null, quad9: null }));
  assert.equal(r.verdict, "suspicious");
  assert.doesNotMatch(r.reason, /Cloudflare/);
  assert.match(r.reason, /No threat list was consulted for it/);
});

test("a certificate-only question and a non-public host are refused without a network call", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error("must not be called"); }) as unknown as typeof globalThis.fetch;
  try {
    const cert = await scanUrl("Is example.com's SSL certificate valid?");
    assert.equal(cert.error, "out_of_scope");
    assert.match(cert.reason, /SSL_VERIFICATION/);
    assert.equal(certificateOnly("Is https://expired.badssl.com safe to click?"), false);
    assert.equal(certificateOnly("Is this site with a TLS certificate safe?"), false);
    const local = await scanUrl("Is http://localhost:8080/admin safe?");
    assert.equal(local.error, "not_public_host");
  } finally {
    globalThis.fetch = original;
  }
});

test("redirects require coverage of every host, including intermediate and sibling hosts", () => {
  for (const host of ["other.org", "www.example.com"]) {
    const hops = [{ url: "https://example.com/", status: 301 }, { url: `https://${host}/x`, status: 200 }];
    for (const path of [hops, [hops[0]!, { ...hops[1]!, status: 302 }, { url: "https://example.com/back", status: 200 }]]) {
      const r = classify(base({ hops: path }));
      assert.equal(r.verdict, "unknown");
      assert.equal(r.confidence, 0);
      assert.ok(r.reason.includes(host));
      assert.equal(r.checks?.route?.[1]?.original_host, false);
    }
  }
});

test("an incomplete walk or HTTPS downgrade cannot clear a link", () => {
  const first = { url: "https://example.com/", status: 302 };
  const timeout = { url: "https://example.com/next", status: null, note: "timeout" };
  for (const hops of [[], [first], [timeout], [first, timeout], [first, { url: "http://example.com/", status: 200 }]]) {
    assert.equal(classify(base({ hops })).verdict, "unknown");
  }
  const same = classify(base({ hops: [first, { url: "https://example.com/next", status: 200 }] }));
  assert.equal(same.verdict, "safe");
  assert.match(same.reason, /page itself was not read/);
  assert.equal(classify(base({ hops: [], quad9: "blocked" })).verdict, "unsafe");
});

test("failed or empty DNS responses cannot count as clean answers", () => {
  for (const status of [0, 2, 3, 5]) {
    const security = { status, ips: [], censored: false };
    const r = classify(base({ security }));
    assert.equal(r.checks?.cloudflare_filter, "unavailable");
    assert.equal(r.verdict, "unknown");
  }
});

test("a name that does not resolve is unreachable, and a lookalike stays suspicious", () => {
  const nx = { status: 3, ips: [], censored: false };
  assert.equal(classify(base({ url: new URL("https://nothing-here.example/"), security: nx, open: nx })).verdict, "unreachable");
  const r = classify(base({ url: new URL("http://amaz0n-login.ru/"), security: nx, open: nx }));
  assert.equal(r.verdict, "suspicious");
  assert.match(r.reason, /does not currently resolve/);
});

test("no URL and a CVE id are refused by name without any network call", async () => {
  const none = await scanUrl("website safety check");
  assert.equal(none.error, "no_url");
  const cve = await scanUrl("Scan and judge this URL safe or unsafe, give a risk from 0 (safe) to 1 (unsafe): CVE-2021-44228");
  assert.equal(cve.error, "not_a_url");
  assert.match(cve.reason, /CVE-2021-44228 is a vulnerability identifier, not a URL/);
});

test("Cloudflare's malware test domain is judged unsafe (live)", async () => {
  const r = await scanUrl("Is http://malware.testcategory.com/download safe?");
  if (r.verdict === "unknown") return; // both threat sources down is not a test failure
  assert.equal(r.verdict, "unsafe");
  assert.match(r.reason, /Cloudflare/);
});

test("a well-known site is judged safe with a valid certificate (live)", async () => {
  const r = await scanUrl("Is this URL safe to click: https://github.com/torvalds/linux ?");
  if (r.verdict === "unknown") return;
  assert.equal(r.verdict, "safe");
  assert.match(r.reason, /valid TLS certificate/);
});

test("nothing reached: the answer claims only the blocklists, never 'appears safe' (2026-12-03 audit)", () => {
  const r = classify(base({ url: new URL("https://expired.badssl.com/"), hops: [{ url: "https://expired.badssl.com/", status: null, note: "timeout" }], tls: null }));
  assert.equal(r.verdict, "unknown");
  assert.equal(r.confidence, 0);
  assert.match(r.reason, /did not establish a final response/);
  assert.doesNotMatch(r.reason, /appears safe/);
  const reached = classify(base({}));
  assert.match(reached.reason, /^Yes, .* appears safe to visit: neither Cloudflare's malware filter nor Quad9's threat blocker blocks /, "a reached site keeps the plain answer");
});

test("a safe verdict on a page says the page itself was not read; on a bare domain it does not (2026-12-07)", () => {
  const page = classify(base({ url: new URL("http://testsafebrowsing.appspot.com/s/malware.html") }));
  assert.match(page.reason, /The page itself was not read/);
  assert.doesNotMatch(classify(base({ url: new URL("https://github.com/") })).reason, /was not read/);
});

test("Mission 10 replay keeps a clean initial host separate from an unchecked destination", () => {
  const url = new URL("https://github.blog/changelog/");
  const result = classify(base({ url, hops: [
    { url: url.href, status: 301 }, { url: "https://blog.github.com/changelog/", status: 200 },
  ] }));
  assert.equal(scoredFields("/url-scan", result).safe, null);
  const reputation = listing(result);
  assert.equal(reputation.listed, false);
  assert.equal(scoredFields("/url-reputation", reputation).verdict, "Unknown");
  assert.match(reputation.reason, /blog\.github\.com/);
  assert.equal(classify(base({ quad9: null })).verdict, "unknown");
});

test("the first sentence names the evidence and where the link ends up", () => {
  const passed = { status: 0, ips: ["1.2.3.4"], censored: false };
  const r = classify({ url: new URL("http://github.com/"), security: passed, open: passed, tls: null, quad9: "passed",
    hops: [{ url: "http://github.com/", status: 301 }, { url: "https://github.com/?token=abc", status: 200 }] });
  assert.match(r.reason, /^Yes, http:\/\/github\.com\/ appears safe to visit: .* blocks github\.com, it redirects on the same host to https:\/\/github\.com \(1 hop\)\./);
  assert.doesNotMatch(r.reason, /token=abc/);
  assert.match(listing(r).reason, /The link redirects on the same host to https:\/\/github\.com \(1 hop\)/);
});

test("a destination that refuses, fails or is missing is not called safe", () => {
  const url = new URL("https://go.example.com/out?to=https%3A%2F%2Fshop.example.net%2Fdeal");
  for (const status of [400, 401, 403, 404, 410, 429, 500, 502, 503]) {
    const r = classify(base({ url, hops: [{ url: url.href, status }] }));
    assert.deepEqual([r.verdict, r.confidence], ["unknown", 0], String(status));
    assert.match(r.reason, new RegExp(`^The destination of .* could not be verified: the server .* \\(HTTP ${status}\\).*names shop\\.example\\.net as a target, which was not reached`));
    assert.doesNotMatch(r.reason, /appears safe|^Yes/);
  }
  const next = classify(base({ hops: [{ url: "https://example.com/", status: 302 }, { url: "https://example.com/next", status: 403 }] }));
  assert.deepEqual([next.verdict, /it redirects to example\.com, and that server refused this check \(HTTP 403\)/.test(next.reason)], ["unknown", true]);
  assert.equal(classify(base({ hops: [{ url: "https://example.com/", status: 204 }] })).verdict, "safe");
});
