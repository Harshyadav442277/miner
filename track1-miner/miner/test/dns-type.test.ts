import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { envelope } from "../src/envelope";
import { lookupDns, unsupportedType } from "../src/dns";

// type=BANANA was answered with A records (inventory, 2026-12-28).

/** Both resolvers answer every query with one record of the type asked; the queries are returned. */
function stub(t: TestContext): URLSearchParams[] {
  const original = globalThis.fetch;
  const asked: URLSearchParams[] = [];
  globalThis.fetch = (async (url: string) => {
    const q = new URL(url).searchParams;
    asked.push(q);
    const type = { A: 1, MX: 15, TXT: 16, AAAA: 28 }[q.get("type")!];
    return Response.json({ Status: 0, AD: false, Answer: [{ name: q.get("name"), type, TTL: 60, data: "192.0.2.1" }] });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  return asked;
}

test("a type parameter that is not a supported record type is refused, with nothing read", async (t) => {
  const asked = stub(t);
  for (const [question, type] of [["", "BANANA"], ["", "srv"], ["", "ANY"], ["What are the MX records for example.com?", "DNSKEY"], ["reverse DNS for 192.0.2.1", "HTTPS"]] as const) {
    const r = await lookupDns(question, "example.com", type);
    assert.equal(r.error, "unsupported_record_type", type);
    assert.equal(r.records, null, "an empty list would say that no record exists");
    assert.equal(r.record_type, null);
    const { answer } = envelope(r) as { answer: string };
    assert.match(answer, new RegExp(`^"${type}" is not a DNS record type`));
    assert.match(answer, /supported types are A, NS, CNAME, SOA, PTR, MX, TXT, AAAA, CAA/);
  }
  assert.equal(asked.length, 0);
});

test("a question that names an unsupported record type is refused too", () => {
  assert.equal(unsupportedType("", "Show the SRV records of example.com"), "SRV");
  assert.equal(unsupportedType("", "Resolve the https record for example.com"), "HTTPS");
  assert.equal(unsupportedType("", "example.com, type NAPTR"), "NAPTR");
});

test("supported types and questions that name none are not refused", () => {
  for (const type of ["A", "aaaa", "MX records", "ipv6", "SPF", "", " ", "unknown", "N/A"]) assert.equal(unsupportedType(type, "example.com"), null, type);
  for (const q of ["What is the IP of https://example.com?", "DNS records of example.com", "Does example.com have DNSSEC, with a DS record?",
    "MX and SRV records of example.com", "Tell me about loc.gov"]) assert.equal(unsupportedType("", q), null, q);
});

test("a request with no type, or a placeholder for one, still reads A records and says so", async (t) => {
  const asked = stub(t);
  for (const type of ["", "unknown"]) {
    const r = await lookupDns("", "example.com", type);
    assert.equal(r.verdict, "resolved");
    assert.equal(r.record_type, "A");
    assert.match(r.reason, /No record type was named, so A records were looked up\.$/);
  }
  assert.ok(asked.every((q) => q.get("type") === "A"));
});

test("a type parameter in other words is read as the type it means", async (t) => {
  const asked = stub(t);
  await lookupDns("", "example.com", "mx");
  await lookupDns("", "example.com", "ipv6");
  await lookupDns("", "example.com", "DMARC");
  assert.deepEqual(asked.filter((_, i) => i % 2 === 0).map((q) => `${q.get("name")} ${q.get("type")}`), ["example.com MX", "example.com AAAA", "_dmarc.example.com TXT"]);
});
