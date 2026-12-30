import { test } from "node:test";
import assert from "node:assert/strict";
import { dnssecState, spelled, asksPropagation } from "../src/dns-checks";
import { asksProtocols, comparison, daysAsked, hostsAsked, protocolSentence } from "../src/ssl-checks";
import { clearingRelease } from "../src/securityreview";
import { phaseTrialsAnswer } from "../src/phase-trials";
import { areaAsk, datesIn, kevAsk, kevOutcome, policyAsk, quakeConditions } from "../src/eventfacts";
import type { SslResult } from "../src/ssl";
import { versionLead } from "../src/ssl-checks";
import { periodIn } from "../src/eventfacts";
import { spfOnly } from "../src/dns";
import { lookalikeMarkers } from "../src/urlscan";
import { parseQuery } from "../src/currency";
import { unwrappedBy } from "../src/onchain";
import { extremeSentence } from "../src/weather-kinds";
import { quotedTitle } from "../src/paperfraud";
import { assessScenario } from "../src/fraudscenario";

const answer = (status: string | null, ad: boolean | null = null) => ({ status, dnssec_validated: ad });

test("DNSSEC: failing only with validation on is bogus, no DS record is unsigned", () => {
  assert.equal(dnssecState([answer("SERVFAIL"), answer("SERVFAIL")], [answer("NOERROR")], null), "bogus");
  assert.equal(dnssecState([answer("NOERROR", true), answer("NOERROR", true)], [], ["1 2 3"]), "secure");
  assert.equal(dnssecState([answer("NOERROR", false), answer("NOERROR", false)], [], []), "unsigned");
  // A DS record that could not be read, or an outage that persists without validation, settles nothing.
  assert.equal(dnssecState([answer("NOERROR", false)], [], null), null);
  assert.equal(dnssecState([answer("SERVFAIL")], [answer("SERVFAIL")], null), null);
});

test("DNS: nameserver records are spelled as resolver records are", () => {
  assert.deepEqual(spelled("MX", [{ priority: 10, exchange: "MX.example.com." }]), ["10 mx.example.com"]);
  assert.deepEqual(spelled("TXT", [["v=spf1 ", "-all"]]), ["v=spf1 -all"]);
  assert.equal(asksPropagation("Has the MX change for example.com propagated?"), true);
  assert.equal(asksPropagation("What is the MX record of example.com?"), false);
});

test("TLS: the questions that ask for more than one handshake", () => {
  assert.equal(asksProtocols("Does this server still accept TLS 1.0?"), true);
  assert.equal(asksProtocols("Is the SSL certificate for github.com valid?"), false);
  assert.equal(daysAsked("Does the certificate expire within 30 days?"), 30);
  assert.equal(daysAsked("Will it need renewing in the next two weeks?"), 14);
  assert.equal(daysAsked("Was it issued in the last 30 days?"), null);
  assert.deepEqual(hostsAsked("Which expires first, github.com or gitlab.com?"), ["github.com", "gitlab.com"]);
  assert.deepEqual(hostsAsked("Is github.com valid?"), []);
  const s = protocolSentence("h.example", { TLSv1: true, "TLSv1.1": false, "TLSv1.2": true, "TLSv1.3": null });
  assert.match(s, /^Yes, h\.example still accepts TLS 1\.0/);
  assert.match(s, /TLS 1\.3 not established/);
});

test("TLS: several hosts are ordered by days left, expired first", () => {
  const r = (domain: string, days: number | null, verdict = "valid") => ({ domain, verdict, days_remaining: days, valid_to: days === null ? null : "2027-01-01" }) as unknown as SslResult;
  const got = comparison([r("b.example", 40), r("a.example", -3, "expired"), r("c.example", null, "unreachable")], "Which expire within 60 days?");
  assert.match(got.reason, /^2 of 3 expire within 60 days: a\.example, b\.example\./);
  assert.match(got.reason, /a\.example: expired 3 days ago/);
  assert.equal(got.valid, false);
});

test("advisories: the release named is one OSV lists nothing for, after following later advisories", async () => {
  const real = globalThis.fetch;
  const vuln = (fixed: string) => ({ id: "GHSA-x", affected: [{ package: { name: "p" }, ranges: [{ type: "ECOSYSTEM", events: [{ fixed }] }] }] });
  globalThis.fetch = (async (_u: unknown, o: { body: string }) => {
    const v = JSON.parse(o.body).version as string;
    return { ok: true, json: async () => (v === "2.0.0" ? { vulns: [{ ...vuln("2.1.0"), id: "GHSA-y" }] } : {}) };
  }) as unknown as typeof fetch;
  try {
    assert.equal(await clearingRelease("p", "npm", "1.0.0", [vuln("1.5.0"), vuln("2.0.0")]), "2.1.0");
    assert.equal(await clearingRelease("p", "npm", "1.0.0", [{ id: "GHSA-z" }]), null);
  } finally {
    globalThis.fetch = real;
  }
});

test("trials: a short result is listed whole", () => {
  const trial = (id: string, title: string) => ({ id, title, phase: "Phase 3", status: "completed", conditions: [], interventions: [], sponsor: null, results_posted: false, acronym: null }) as never;
  const got = phaseTrialsAnswer("s", { words: "resmetirom steatohepatitis", phases: ["3"], status: null }, 2, [trial("NCT00000001", "Resmetirom in steatohepatitis"), trial("NCT00000002", "Resmetirom in another group")]);
  assert.match(got.answer!, /NCT00000001.*NCT00000002/);
});

test("event contracts: the record's own terms are read from the question", () => {
  const quito = areaAsk('A contract pays if a quake of magnitude 5.5 or above struck within 100 km of Quito (-0.18, -78.47) from 22 July 2022 to 31 July 2022 (UTC, both days included).')!;
  assert.deepEqual(quito, { minMagnitude: 5.5, radiusKm: 100, place: "Quito", latitude: -0.18, longitude: -78.47, start: "2022-07-22", end: "2022-07-31" });
  assert.equal(areaAsk("Earthquake of magnitude 5.5 or more within 300 km of Sapporo (43.06, 141.35) on 2 June 2025 (UTC day).")!.end, "2025-06-02");
  assert.deepEqual(quakeConditions('"magnitude exceeded 6.1 and depth was at most 35 km"').map((c) => [c.field, c.op, c.level]), [["magnitude", ">", 6.1], ["depth", "<=", 35]]);
  assert.deepEqual(datesIn("on March 8, 2023 and 2023-05-25, not 4.10%"), ["2023-03-08", "2023-05-25"]);
  assert.deepEqual(policyAsk("was the interest rate on the main refinancing operations of the Eurosystem at or above 4.10% on 25 May 2023?"), { rate: "mro", date: "2023-05-25", op: ">=", level: 4.1 });
  assert.equal(policyAsk("Did the Bank of England cut Bank Rate at its December 2025 meeting?"), null);
  assert.deepEqual(kevAsk("CVE-2021-44228 will be on CISA's KEV list by 15 December 2021."), { cve: "CVE-2021-44228", by: "2021-12-15" });
});

test("event contracts: a future deadline is not yet a No", () => {
  const ask = { cve: "CVE-2030-1111", by: "2030-06-01" };
  assert.equal(kevOutcome(ask, undefined, "2030-01-01"), null);
  assert.equal(kevOutcome(ask, undefined, "2030-07-01")!.yes, false);
  assert.equal(kevOutcome(ask, { added: "2030-05-01" } as never, "2030-05-02")!.yes, true);
  assert.equal(kevOutcome(ask, { added: "2030-06-02" } as never, "2030-07-01")!.yes, false);
});

test("answers name what was asked: a TLS version, the SPF record, a month, an Apple product", () => {
  const support = { TLSv1: false, "TLSv1.1": false, "TLSv1.2": true, "TLSv1.3": true } as const;
  assert.equal(versionLead("h.example", support, "Is TLS 1.3 supported?"), "Yes, h.example accepts TLS 1.3.");
  assert.equal(versionLead("h.example", support, "Does it allow TLS 1.0?"), "No, h.example does not accept TLS 1.0.");
  assert.equal(versionLead("h.example", support, "Which TLS versions?"), null);
  assert.deepEqual(periodIn("Tokyo in January 2024?"), ["2024-01-01", "2024-01-31"]);
  const txt = spfOnly({ name: "h.example", verdict: "resolved", records: ["google-site=1", "v=spf1 -all"] } as never);
  assert.equal(txt.reason, "The SPF record of h.example is: v=spf1 -all");
  assert.match(lookalikeMarkers(new URL("https://findmy-iphone.support/x"))[0]!, /apple/);
  assert.deepEqual(lookalikeMarkers(new URL("https://www.icloud.com/")), []);
});

test("figures are read as written: scale words, an unwrap, the hottest hour, a quoted paper", () => {
  assert.equal(parseQuery("Convert 1.5k EUR to GBP").amount, 1500);
  assert.equal(parseQuery("How much is 2 million yen in US dollars?").amount, 2_000_000);
  assert.equal(parseQuery("convert 100 USD to EUR").amount, 100);
  const log = { address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", topics: ["0x7fcf532c15f0a6db0bd6d0e038bea71d30d808c7d98cb3bf7268a95bf5081b65"], data: "0x0de0b6b3a7640000" };
  assert.equal(unwrappedBy("ethereum", [log]), 10n ** 18n);
  assert.equal(unwrappedBy("base", [log]), 0n);
  assert.equal(extremeSentence("What will the maximum temperature be?", "Madrid", "tomorrow", 4.2, 9), "The highest temperature forecast for Madrid over tomorrow is 9°C.");
  assert.match(extremeSentence("Temperature in Fahrenheit?", "Oslo", "tomorrow", 0, 10)!, /32°F \(0°C\) to 50°F/);
  assert.equal(extremeSentence("Will it rain?", "Oslo", "tomorrow", 0, 10), null);
  assert.equal(quotedTitle("Has the paper 'A study of cell fate conversion' been retracted?"), "A study of cell fate conversion");
  assert.equal(quotedTitle("It's the bank's rule, isn't it?"), null);
  assert.equal(assessScenario("The bank fraud team says move your savings to a safe account and do not tell staff. It is urgent.")!.verdict, "high_risk");
});
