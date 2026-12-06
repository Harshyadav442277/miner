import { test } from "node:test";
import assert from "node:assert/strict";
import { lookupDns, recordType, reverseName } from "../src/dns";

// Held-out H107 (2026-12-06): "reverse DNS for 8.8.4.4" was answered "No domain name was supplied". The PTR is dns.google.

test("reverse names: IPv4 octets reversed under in-addr.arpa, IPv6 nibbles under ip6.arpa", () => {
  assert.equal(reverseName("8.8.4.4"), "4.4.8.8.in-addr.arpa");
  assert.equal(reverseName("2001:4860:4860::8888"), "8.8.8.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.6.8.4.0.6.8.4.1.0.0.2.ip6.arpa");
  assert.equal(reverseName("999.1.1.1"), null);
  assert.equal(reverseName("example.com"), null);
});

test("a reverse-lookup question asks for PTR", () => {
  assert.equal(recordType("", "reverse DNS for 8.8.4.4"), "PTR");
  assert.equal(recordType("", "what is the PTR record of 1.1.1.1?"), "PTR");
  assert.equal(recordType("", "rDNS 9.9.9.9"), "PTR");
  assert.equal(recordType("", "what hostname does 8.8.8.8 resolve to?"), "PTR");
  assert.equal(recordType("", "MX records for gmail.com"), "MX");
});

test("reverse DNS for an IP asks both resolvers for the PTR and answers with the hostname (H107)", async (t) => {
  const original = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(String(url));
    return Response.json({ Status: 0, AD: false, Answer: [{ name: "4.4.8.8.in-addr.arpa.", type: 12, TTL: 3600, data: "dns.google." }] });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const r = await lookupDns("reverse DNS for 8.8.4.4");
  assert.equal(r.verdict, "resolved");
  assert.equal(r.record_type, "PTR");
  assert.deepEqual(r.records, ["dns.google"]);
  assert.match(r.reason, /8\.8\.4\.4/);
  assert.match(r.reason, /dns\.google/);
  assert.ok(asked.every((u) => u.includes("name=4.4.8.8.in-addr.arpa") && u.includes("type=PTR")), asked.join(" "));
});
