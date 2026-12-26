import { test } from "node:test";
import assert from "node:assert/strict";
import { deadlineAhead, lifeAsked, undatedSeries } from "../src/event-context";
import { resolveEvent } from "../src/eventoutcome";

const NOW = new Date("2026-12-26T12:00:00Z");
async function served(reply: (u: URL) => unknown, run: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL) => { const b = reply(new URL(String(u))); return b ? Response.json(b) : new Response("{}", { status: 404 }); }) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
}
const wd = (u: URL, k: string): string | null => u.host === "www.wikidata.org" ? u.searchParams.get(k) : null;
const time = (t: string) => [{ mainsnak: { datavalue: { value: { time: t } } } }];
const item = (id: string) => [{ mainsnak: { datavalue: { value: { id } } } }];

test("a death is read from the person's record, dated, and the namesake is not used", async () => {
  await served((u) => wd(u, "action") === "wbsearchentities" ? { search: [{ id: "Q43203", label: "Clint Eastwood" }, { id: "Q770786", label: "Clint Eastwood" }, { id: "Q2979323", label: "Clint Eastwood" }] }
    : wd(u, "action") === "wbgetentities" ? { entities: {
      Q43203: { claims: { P31: item("Q5"), P570: time("+2026-12-22T00:00:00Z") }, descriptions: { en: { value: "American actor and film director" } }, sitelinks: Object.fromEntries([...Array(120)].map((_, i) => [`w${i}`, {}])) },
      Q770786: { claims: { P31: item("Q134556") }, sitelinks: {} }, Q2979323: { claims: { P31: item("Q5") }, sitelinks: { enwiki: {} } } } } : u.host.includes("espn") ? { events: [] } : null, async () => {
    const r = await resolveEvent("Clint Eastwood died?", NOW);
    assert.deepEqual([r.outcome, r.resolved_at, r.source], ["Yes", "2026-12-22", "https://www.wikidata.org/wiki/Q43203"]);
    assert.match(r.reason, /^Yes: Clint Eastwood \(American actor and film director\) died on 2026-12-22, as recorded on Wikidata/);
    assert.equal((await resolveEvent("Is Clint Eastwood still alive?", NOW)).outcome, "No");
  });
  assert.equal(lifeAsked("Did the 2022 attack die down?"), null);
  assert.equal(lifeAsked("Will Clint Eastwood die by 2027?"), null);
});

test("a series with no date is not settled by another day's market", async () => {
  assert.equal(undatedSeries("Bitcoin Up or Down"), true);
  assert.equal(undatedSeries("Bitcoin Up or Down on July 26?"), false);
  await served(() => ({ events: [] }), async () => {
    const r = await resolveEvent("Bitcoin Up or Down", NOW);
    assert.deepEqual([r.verdict, r.outcome], ["unresolved", null]);
  });
});

test("a deadline is ahead or it is not", () => {
  assert.deepEqual(["Will ZIEXTENZO launch by July 2027?", "Will Neuralink's ALS trial enroll patients by March?", "Will it end by 2027?", "Did it end by July 2024?", "Will it be shown by the BBC?"].map((q) => deadlineAhead(q, NOW)),
    ["July 2027", "March 2027", "2027", null, null]);
});

test("a question no market covers is answered from the trial's record, the approval or the deadline", async () => {
  const study = (status: string) => ({ totalCount: 1, studies: [{ hasResults: false, protocolSection: { identificationModule: { nctId: "NCT07567092", briefTitle: "A device study" }, statusModule: { overallStatus: status, primaryCompletionDateStruct: { date: "2026-03-01" } }, sponsorCollaboratorsModule: { leadSponsor: { name: "DePuy Synthes" } } } }] });
  const none = (u: URL): unknown => (u.host.includes("polymarket") ? { events: [] } : u.host.includes("espn") ? { events: [] } : u.host.includes("manifold") ? [] : null);
  await served((u) => u.host === "clinicaltrials.gov" ? study("COMPLETED") : none(u), async () => {
    const r = await resolveEvent("Will DePuy Synthes trial NCT07567092 complete by 2027?", NOW);
    assert.deepEqual([r.outcome, r.source, r.resolved_at], ["Yes", "https://clinicaltrials.gov/study/NCT07567092", "2026-03-01"]);
  });
  await served((u) => u.host === "clinicaltrials.gov" ? study("RECRUITING") : none(u), async () => {
    const r = await resolveEvent("Will DePuy Synthes trial NCT07567092 complete by 2027?", NOW);
    assert.deepEqual([r.verdict, r.outcome], ["unresolved", null]);
    assert.match(r.reason, /^Not settled yet: the study NCT07567092 .* is recruiting participants/);
  });
  await served((u) => u.host === "api.fda.gov" ? { results: [{ application_number: "BLA761045", sponsor_name: "SANDOZ INC", submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20191104" }], products: [{ brand_name: "ZIEXTENZO", marketing_status: "Prescription", active_ingredients: [{ name: "PEGFILGRASTIM-BMEZ" }] }] }] } : none(u), async () => {
    const r = await resolveEvent("Will ZIEXTENZO launch by July 2027?", NOW);
    assert.match(r.reason, /^Not settled here: the FDA approved ZIEXTENZO by SANDOZ INC on 2019-11-04 \(BLA761045\).*July 2027, has not passed/);
    assert.equal(r.outcome, null);
  });
});

test("a final is found by full text when its label starts with other words", async () => {
  await served((u) => wd(u, "action") === "wbsearchentities" ? { search: [] } : wd(u, "action") === "query" ? { query: { search: [{ title: "Q127271562" }, { title: "Q128304298" }] } }
    : wd(u, "action") === "wbgetentities" ? { entities: {
      Q127271562: { id: "Q127271562", labels: { en: { value: "2024 Wimbledon Championships – wheelchair men's singles" } }, claims: { P1346: item("Q26951148"), P585: time("+2024-00-00T00:00:00Z") } },
      Q128304298: { id: "Q128304298", labels: { en: { value: "2024 Wimbledon Championships – Men's singles final" } }, claims: { P1346: item("Q85518537"), P585: time("+2024-07-14T00:00:00Z") } },
      Q85518537: { id: "Q85518537", labels: { en: { value: "Carlos Alcaraz" } } }, Q26951148: { id: "Q26951148", labels: { en: { value: "Alfie Hewett" } } } } }
      : u.host.includes("polymarket") || u.host.includes("espn") ? { events: [] } : u.host.includes("manifold") ? [] : null, async () => {
    const r = await resolveEvent("Did Novak Djokovic win the Wimbledon 2024 men's singles final?", NOW);
    assert.deepEqual([r.outcome, r.winner], ["No", "Carlos Alcaraz"]);
  });
});
