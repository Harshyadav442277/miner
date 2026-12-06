import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeTarget } from "../src/ssl";

// Held-out 2026-12-06: "revoked.badssl.com certificate" was answered "No hostname was supplied" (H103, a two-word question the
// three-token rule for mining free text rejected), and "is the certificate for 1.1.1.1 valid?" likewise (H102, an IP literal).

test("a hostname with one scaffolding word is a hostname (H103)", () => {
  for (const [q, host] of [
    ["revoked.badssl.com certificate", "revoked.badssl.com"],
    ["ssl github.com", "github.com"],
    ["tls status cloudflare.com", "cloudflare.com"],
    ["Cert for example.org?", "example.org"],
  ] as const) assert.deepEqual(normalizeTarget(q), { host, port: 443 }, q);
});

test("a typo'd domain with a stray word is still not salvaged into a different host", () => {
  assert.equal(normalizeTarget("exa mple.com"), null);
  assert.equal(normalizeTarget("my favourite.com"), null);
});

test("an IP literal in a sentence is a target (H102)", () => {
  assert.deepEqual(normalizeTarget("is the certificate for 1.1.1.1 valid?"), { host: "1.1.1.1", port: 443 });
  assert.deepEqual(normalizeTarget("check tls on 8.8.8.8:853"), { host: "8.8.8.8", port: 853 });
  // Not an address: an out-of-range octet or a version number.
  assert.equal(normalizeTarget("what does version 300.1.1.1 mean for the certificate"), null);
});
