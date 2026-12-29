import { test } from "node:test";
import assert from "node:assert/strict";
import { timelines } from "../src/bod-timeline";
import { clearKevCache, readKev } from "../src/exploit-feeds";
import { exposureOf, findings, unreadIds } from "../src/vuln-findings";
import { readSsvc, triageVulnerabilities } from "../src/vuln-triage";

const Y = true, N = false;

test("all sixteen rows of BOD 26-04 Table 1", () => {
  // Exposed, KEV, automatable, total control, days (0 = system upgrade), forensic triage; transcribed from cisa.gov 2026-12-25.
  const rows: Array<[boolean, boolean, boolean, boolean, number, boolean]> = [
    [Y, Y, Y, Y, 3, Y], [Y, Y, Y, N, 3, N], [Y, Y, N, Y, 3, Y], [Y, Y, N, N, 14, N], [Y, N, Y, Y, 3, N], [Y, N, Y, N, 14, N], [Y, N, N, Y, 14, N], [Y, N, N, N, 60, N],
    [N, Y, Y, Y, 3, Y], [N, Y, Y, N, 14, N], [N, Y, N, Y, 14, N], [N, Y, N, N, 14, N], [N, N, Y, Y, 60, N], [N, N, Y, N, 60, N], [N, N, N, Y, 0, N], [N, N, N, N, 0, N],
  ];
  assert.equal(rows.length, 16);
  for (const [exposed, kev, automatable, total_impact, days, forensic] of rows) {
    const { most, least } = timelines({ exposed, kev, automatable, total_impact });
    assert.equal(most, least);
    assert.deepEqual([most.days ?? 0, most.forensic_triage], [days, forensic], JSON.stringify([exposed, kev, automatable, total_impact]));
  }
});

test("an unknown fact gives the range it leaves open, not a guess", () => {
  const r = timelines({ exposed: null, kev: Y, automatable: N, total_impact: Y });
  assert.deepEqual([r.most.days, r.most.forensic_triage, r.least.days], [3, true, 14]);
  const settled = timelines({ exposed: null, kev: Y, automatable: Y, total_impact: Y });
  assert.equal(settled.most, settled.least, "exposure does not matter here");
});

test("exposure is read per finding when findings differ, else for the list", () => {
  assert.equal(exposureOf("on a server that is not internet-facing"), false);
  assert.equal(exposureOf("an internet-facing payments service"), true);
  assert.equal(exposureOf("a server"), null);
  const each = findings("CVE-2021-44228 on an internet-facing server; CVE-2023-50387 on an internal resolver");
  assert.deepEqual(each.map((f) => f.exposed), [true, false]);
  const list = findings("Rank CVE-2021-44228, CVE-2019-0880 and CVE-2023-50387 on an internet-facing payments service");
  assert.deepEqual(list.map((f) => [f.exposed, f.critical]), [[true, true], [true, true], [true, true]]);
  const bracket = findings("CVE-2021-44228 (internal), CVE-2019-0880, cve-2021-44228");
  assert.deepEqual(bracket.map((f) => [f.cve_id, f.exposed]), [["CVE-2021-44228", false], ["CVE-2019-0880", null]]);
  assert.deepEqual(findings("CVE-2021-44228", "internal").map((f) => f.exposed), [false]);
});

test("CISA's decision points are read from its container, and a truncated catalogue is refused", () => {
  const record = { containers: { adp: [{ metrics: [{ other: { type: "ssvc", content: { options: [{ Exploitation: "active" }, { Automatable: "yes" }, { "Technical Impact": "total" }] } } }] }] } };
  assert.deepEqual(readSsvc(record), { exploitation: "active", automatable: true, total_impact: true });
  assert.deepEqual(readSsvc({}), { exploitation: null, automatable: null, total_impact: null });
  assert.equal(readKev({ dateReleased: "2026-12-23", count: 1867, vulnerabilities: [{ cveID: "CVE-1", dateAdded: "x" }] }), null);
});

const DB: Record<string, { cvss: number; kev?: string; epss: number; auto: string; impact: string }> = {
  "CVE-2021-44228": { cvss: 10, kev: "Known", epss: 0.99999, auto: "yes", impact: "total" },
  "CVE-2019-0880": { cvss: 7.8, kev: "Unknown", epss: 0.03, auto: "no", impact: "total" },
  "CVE-2023-50387": { cvss: 7.5, epss: 0.9999, auto: "yes", impact: "partial" },
};
async function live(down: string[], run: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  clearKevCache();
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (down.some((d) => url.href.includes(d))) throw new Error("down");
    const id = /CVE-\d{4}-\d{4,}(?=\.json|$)/.exec(url.pathname)?.[0] ?? "";
    if (url.href.includes("known_exploited")) {
      const listed = Object.entries(DB).filter(([, v]) => v.kev).map(([cveID, v]) => ({ cveID, dateAdded: "2022-05-23", dueDate: "2022-06-13", knownRansomwareCampaignUse: v.kev, vulnerabilityName: "n" }));
      const filler = Array.from({ length: 1200 }, (_, i) => ({ cveID: `CVE-1999-${1000 + i}`, dateAdded: "2022-01-01" }));
      return Response.json({ dateReleased: "2026-12-23T17:48:01Z", count: listed.length + filler.length, vulnerabilities: [...listed, ...filler] });
    }
    if (url.hostname === "api.first.org") return Response.json({ data: url.searchParams.get("cve")!.split(",").filter((c) => DB[c]).map((cve) => ({ cve, epss: String(DB[cve]!.epss), percentile: "0.9", date: "2026-12-25" })) });
    const v = DB[id];
    if (url.hostname === "raw.githubusercontent.com") {
      if (id === "CVE-2020-0001") return Response.json({ id, vulnStatus: "Rejected", metrics: {} });
      return v ? Response.json({ id, vulnStatus: "Analyzed", metrics: { cvssMetricV31: [{ source: "nvd@nist.gov", type: "Primary", cvssData: { version: "3.1", baseScore: v.cvss, baseSeverity: v.cvss >= 9 ? "CRITICAL" : "HIGH" } }] } }) : new Response("", { status: 404 });
    }
    if (url.hostname === "cveawg.mitre.org") return v ? Response.json({ containers: { adp: [{ metrics: [{ other: { type: "ssvc", content: { options: [{ Automatable: v.auto }, { "Technical Impact": v.impact }] } } }] }] } }) : new Response("", { status: 404 });
    return new Response("", { status: 403 }); // the NVD, refusing as it does from shared addresses
  }) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; clearKevCache(); }
}

test("the answer gives every deadline and names every identifier left out", async () => {
  await live([], async () => {
    const r = await triageVulnerabilities("Rank CVE-2023-50387, CVE-2020-0001, CVE-2019-0880, CVE-2026-9999999 and CVE-2021-44228 on an internal server");
    assert.match(r.answer!, /^Fix CVE-2021-44228 first, within 3 days/);
    assert.match(r.answer!, /Then CVE-2019-0880 within 14 days; CVE-2023-50387 within 60 days\./);
    assert.match(r.answer!, /Left out: CVE-2020-0001, the CVE was rejected \(withdrawn\); CVE-2026-9999999, no published record/);
    assert.doesNotMatch(r.answer!, /was not stated/);
    const one = await triageVulnerabilities("When must CVE-2019-0880 be fixed on an internal server?");
    assert.doesNotMatch(one.answer!, /Then|Left out/);
    const own = await triageVulnerabilities("We triage on score multiplied by what an hour of downtime costs: CVE-2019-0880 CVSS 7.8, $9,000; CVE-2021-44228 CVSS 10, $100");
    assert.equal(own.priority_order[0], "CVE-2019-0880");
    assert.equal(own.answer, undefined, "CISA's order is not served as the caller's");
  });
});

test("a list is ordered by the directive's timeline, not by CVSS or EPSS alone", async () => {
  await live([], async () => {
    const r = await triageVulnerabilities("Rank CVE-2023-50387, CVE-2019-0880 and CVE-2021-44228 on an internal server");
    assert.deepEqual(r.priority_order, ["CVE-2021-44228", "CVE-2019-0880", "CVE-2023-50387"]);
    assert.deepEqual(r.findings.map((f) => f.days), [3, 14, 60]);
    assert.equal(r.verdict, "ranked");
    assert.equal(r.findings[0]!.forensic_triage, true);
    assert.equal(r.findings[0]!.ransomware_use, true);
    assert.match(r.reason, /^Fix CVE-2021-44228 first, within 3 days, with forensic triage/);
  });
});

test("one CVE carries its NVD score, and an unstated exposure gives both dates", async () => {
  await live([], async () => {
    const r = await triageVulnerabilities("", "CVE-2019-0880");
    assert.deepEqual([r.cve_id, r.cvss_base_score, r.verdict], ["CVE-2019-0880", 7.8, "ranked"]);
    assert.deepEqual(r.excluded, [], "nothing left out is said, not omitted");
    assert.deepEqual([r.findings[0]!.days, r.findings[0]!.at_latest, r.findings[0]!.internet_facing], [3, "within 14 days", null]);
    assert.match(r.reason, /was not stated/);
  });
});

test("an unread catalogue is unknown, never 'not exploited'", async () => {
  await live(["known_exploited"], async () => {
    const r = await triageVulnerabilities("CVE-2023-50387 on an internet-facing server");
    assert.equal(r.verdict, "partial");
    assert.equal(r.findings[0]!.known_exploited, null);
    assert.deepEqual(r.findings[0]!.not_read, ["CISA KEV"]);
    assert.deepEqual([r.findings[0]!.days, r.findings[0]!.at_latest], [3, "within 14 days"]);
    assert.doesNotMatch(r.reason, /not in CISA's exploited catalogue/);
  });
  await live(["http"], async () => {
    const r = await triageVulnerabilities("CVE-2023-50387");
    assert.deepEqual([r.verdict, r.error, r.findings.length], ["unknown", "upstream_unavailable", 0]);
  });
});

test("an unpublished or rejected id is left out, not ranked", async () => {
  await live([], async () => {
    const r = await triageVulnerabilities("CVE-2028-1101, CVE-2020-0001 and CVE-2021-44228, internet-facing");
    assert.deepEqual(r.priority_order, ["CVE-2021-44228"]);
    assert.deepEqual(r.excluded!.map((x) => x.cve_id), ["CVE-2028-1101", "CVE-2020-0001"]);
    assert.equal((await triageVulnerabilities("CVE-2028-1101")).verdict, "no_valid_cve");
  });
  assert.equal((await triageVulnerabilities("which bug first?")).error, "no_cve");
});

test("an entry that is not a CVE identifier is named, not dropped or repaired", async () => {
  const ids = (q: string, p = ""): string[] => unreadIds(q, p).map((x) => x.cve_id);
  assert.deepEqual(ids("", "CVE-2020-11111, 2018-22222, CVE-2023-12, cve-2020-11111"), ["2018-22222", "CVE-2023-12"]);
  assert.deepEqual(ids("Rank CVE-2020-11111, CVE 2018 22222, CVE-2O19-33333 and GHSA-aaaa-bbbb-cccc"), ["CVE 2018 22222", "CVE-2O19-33333", "GHSA-aaaa-bbbb-cccc"]);
  assert.deepEqual(ids("", "CVE-2020-11111; heartburn"), ["heartburn"]);
  assert.match(unreadIds("", "2018-22222")[0]!.why, /not a CVE identifier \(CVE-YEAR-NUMBER\); send CVE-2018-22222 if that is meant/);
  for (const [q, p] of [["Which of the CVE-2020-11111 and CVE-2019-22222 flaws first?", ""], ["Patch plan 2024-2025 for CVE-2020-11111, due 2026-12-29", ""], ["", "CVE-2020-11111 on an internet-facing server"],
    ["Top CVEs to fix?", ""], ["", "CVE-2020-11111 on a payments server, customer data, internal"], ["fix 2020-11111 (CVE-2020-11111)", ""], ["", "Heartbleed CVE-2014-0160"]] as const) assert.deepEqual(ids(q, p), [], q || p);
  const none = await triageVulnerabilities("", "2018-22222");
  assert.deepEqual([none.verdict, none.excluded!.map((x) => x.cve_id)], ["insufficient_input", ["2018-22222"]]);
  assert.match(none.reason, /^Nothing was triaged: 2018-22222, not triaged/);
});
