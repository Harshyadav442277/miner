import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, withDnssec } from "../src/dns";

const ans = (resolver: string, ad: boolean | null) =>
  ({ resolver, status: "NOERROR", records: ["104.16.132.229"], ttl: 300, dnssec_validated: ad, cnames: [] as string[] });

test("a DNSSEC question is answered from the resolvers' authenticated-data bit (audit 2026-12-05)", () => {
  const ok = withDnssec(compare("cloudflare.com", "A", [ans("Cloudflare 1.1.1.1", true), ans("Google Public DNS", true)]));
  assert.equal(ok.dnssec, "validated");
  assert.match(ok.reason, /^cloudflare\.com answers validate under DNSSEC: both resolvers reported them authenticated/);
  const no = withDnssec(compare("example.org", "A", [ans("Cloudflare 1.1.1.1", false), ans("Google Public DNS", false)]));
  assert.equal(no.dnssec, "not_validated");
  assert.match(no.reason, /unsigned or its signatures do not validate; this check cannot tell which/, "a clear bit is not claimed to mean unsigned");
  const split = withDnssec(compare("x.test", "A", [ans("Cloudflare 1.1.1.1", true), ans("Google Public DNS", false)]));
  assert.equal(split.dnssec, "disagree");
});

test("no DNSSEC reading is claimed when no resolver answered or the name does not exist", () => {
  const out = compare("down.test", "A", [{ ...ans("Cloudflare 1.1.1.1", null), status: null as never }, { ...ans("Google Public DNS", null), status: null as never }]);
  assert.equal(withDnssec(out).dnssec, undefined);
});
