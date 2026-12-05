import { test } from "node:test";
import assert from "node:assert/strict";
import { lookupCve } from "../src/cve";
import { readAnswer } from "../src/dns";

// G423, 2026-12-05 audit: CVE-2021-44228's answer never said CISA lists it as exploited; gmail.com's MX records read
// "10, 20, 30, 40, 5" (a text sort).

test("a record NVD marks as exploited says so, with CISA's dates; one it does not mark is not claimed either way", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const body = (extra: object) => ({ vulnerabilities: [{ cve: { id: "CVE-2021-44228", vulnStatus: "Analyzed", published: "2021-12-10T10:15:09.143",
    descriptions: [{ lang: "en", value: "Apache Log4j2 JNDI features do not protect against attacker controlled LDAP endpoints." }],
    metrics: { cvssMetricV31: [{ source: "nvd@nist.gov", type: "Primary", cvssData: { baseScore: 10, baseSeverity: "CRITICAL", version: "3.1" } }] }, ...extra } }] });
  globalThis.fetch = (async () => Response.json(body({ cisaExploitAdd: "2021-12-10", cisaActionDue: "2021-12-24", cisaVulnerabilityName: "Apache Log4j2 Remote Code Execution Vulnerability" }))) as typeof globalThis.fetch;
  const kev = await lookupCve("CVE-2021-44228");
  assert.equal(kev.known_exploited, true);
  assert.equal(kev.cisa_kev_added, "2021-12-10");
  assert.match(kev.reason, /CISA lists it in its Known Exploited Vulnerabilities catalog \(added 2021-12-10; federal remediation due 2021-12-24\), so it is known to be exploited in the wild\./);
  globalThis.fetch = (async () => Response.json(body({}))) as typeof globalThis.fetch;
  const plain = await lookupCve("CVE-2021-44228");
  assert.equal(plain.known_exploited, false);
  assert.doesNotMatch(plain.reason, /exploited/);
});

test("MX records are listed by preference, lowest first", () => {
  const body = { Status: 0, Answer: ["10 alt1.example.", "40 alt4.example.", "5 main.example.", "20 alt2.example."].map((d) => ({ name: "example.com.", type: 15, TTL: 60, data: d })) };
  assert.deepEqual(readAnswer("Cloudflare", "MX", body).records, ["5 main.example", "10 alt1.example", "20 alt2.example", "40 alt4.example"]);
});

test("reviewed code is numbered so the model reads line numbers instead of counting them", async () => {
  const { numberLines } = await import("../src/review-validation");
  assert.equal(numberLines("a\nb\r\nc"), "1: a\n2: b\n3: c");
});

test("a sentence-opening verb is not part of a person's name (G423)", async () => {
  const { extractContent } = await import("../src/content");
  const r = extractContent("Extract the name, email and phone from: Contact Jane Doe at jane.doe@example.com or +1 415 555 0132 about invoice 8841.");
  assert.match(r.summary, /Name: Jane Doe\./);
  assert.doesNotMatch(r.summary, /Contact Jane/);
});

test("a reply that stops mid-clause is not an answer (G423 audit)", async () => {
  const { endsDangling } = await import("../src/dangling");
  assert.equal(endsDangling("The Zorblax effect is not a recognized concept in cognitive science or any."), true);
  assert.equal(endsDangling("Water's boiling point decreases with altitude, giving. [3]"), true);
  assert.equal(endsDangling("Mars has two moons: Phobos and Deimos [1]."), false);
  assert.equal(endsDangling("It boils at about 71 °C."), false);
});

test("review fixes: valid sentence endings pass, an office record names its own source, off-subject Fed and close questions are left alone", async () => {
  const { endsDangling } = await import("../src/dangling");
  assert.equal(endsDangling("It is bigger than it was."), false);
  assert.equal(endsDangling("That is what it is about."), false);
  assert.equal(endsDangling("Mars is red and"), true);
  const { fomcAsk } = await import("../src/fomc");
  assert.equal(fomcAsk("Did Powell hold a press conference in December 2025?"), null);
  assert.equal(fomcAsk("Did the Fed hold rates in December 2025?")?.kind, "hold");
  const { closeAsk, resolveClose } = await import("../src/priceclose");
  assert.ok(closeAsk("Did MicroStrategy close above $300 on 2025-12-31 as Bitcoin rallied?", new Date("2026-12-05T00:00:00Z")));
  assert.equal(await resolveClose("Did MicroStrategy close above $300 on 2025-12-31 as Bitcoin rallied?", new Date("2026-12-05T00:00:00Z")), null, "the shares of a company are not Bitcoin's close");
  const { registrySubject } = await import("../src/registry");
  assert.equal(registrySubject("Is Limited a thing?").name, "");
  const { article } = await import("../src/filings").then((m) => ({ article: (f: string) => m.filingTitle({ form: f, filed: "2026-11-10", accepted: null, accession: "a", period: null, items: [], url: "u" }) }));
  assert.match(article("SCHEDULE 13G/A"), /^SCHEDULE 13G\/A filed/);
});
