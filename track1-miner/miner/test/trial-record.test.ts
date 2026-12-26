import { test } from "node:test";
import assert from "node:assert/strict";
import { otherTrials, outcomeLead, readTrial, trialBrief, trialSentence, type CtStudy, type Trial } from "../src/trial-record";
import { answerResearch, searchNames, shortFinding } from "../src/research";
import { ownerAsk } from "../src/research-sponsor";

const NOW = new Date("2026-12-26T00:00:00Z");
// Records as ClinicalTrials.gov served them on 2026-12-26.
const study = (id: string, title: string, status: string, phases: string[], due: string, more: { hasResults?: boolean; why?: string; sponsor?: string; n?: number; acronym?: string; conditions?: string[] } = {}): CtStudy => ({
  hasResults: more.hasResults ?? false,
  protocolSection: { identificationModule: { nctId: id, briefTitle: title, ...(more.acronym ? { acronym: more.acronym } : {}) },
    statusModule: { overallStatus: status, primaryCompletionDateStruct: { date: due }, ...(more.why ? { whyStopped: more.why } : {}) },
    sponsorCollaboratorsModule: { leadSponsor: { name: more.sponsor ?? "Sanofi" } }, designModule: { phases, enrollmentInfo: { count: more.n ?? 100 } }, conditionsModule: { conditions: more.conditions ?? [] } },
});
const PETO = study("NCT07702032", "Study of Petosemtamab Plus Chemotherapy Versus Cetuximab Plus Chemotherapy (LiGeR-CRC1)", "RECRUITING", ["PHASE3"], "2029-07", { sponsor: "Genmab", n: 960 });
const FACET = study("NCT08007818", "Long-term Study of Venglustat in Gaucher Disease Type 3 or Fabry Disease", "RECRUITING", ["PHASE3"], "2029-02-27", { acronym: "LEAP FACET" });
const GM2 = study("NCT04221451", "Study to Assess the Efficacy and Safety of Venglustat in Late-onset GM2", "TERMINATED", ["PHASE3"], "2024-12-26", { hasResults: true, why: "Discontinued based on the absence of positive trends on clinical endpoints." });

test("the brief answers whether a trial's outcome is known, not what the study is called", () => {
  const t = readTrial(PETO) as Trial;
  assert.equal(trialBrief(t, true, NOW), "No result yet: Phase 3 trial NCT07702032 is recruiting, due 2029-07.");
  assert.match(`${outcomeLead(t)} the ${trialSentence(t, NOW)}`, /^Not known yet, with no result posted on ClinicalTrials\.gov: the Phase 3 trial NCT07702032 .*sponsored by Genmab, is recruiting 960 participants, with primary completion due 2029-07\.$/);
  assert.equal(trialBrief(readTrial(GM2)!, true, NOW), "Phase 3 trial NCT04221451 was terminated; results are posted.");
  const ended = readTrial(study("NCT04888312", "Mitazalimab", "COMPLETED", ["PHASE1", "PHASE2"], "2025-07-03"))!;
  assert.equal(trialBrief(ended, true, NOW), "Phase 1/2 trial NCT04888312 ended 2025-07; no results posted.");
  assert.equal(trialBrief(readTrial(study("NCT01986881", "VERTIS CV", "COMPLETED", ["PHASE3"], "2019-12-27", { n: 8246, hasResults: true }))!, false, NOW), "NCT01986881: completed, Phase 3, 8,246 participants, ended 2019-12.");
  for (const b of [PETO, FACET, GM2]) assert.ok(trialBrief(readTrial(b)!, true, NOW).length <= 80);
  assert.match(otherTrials([readTrial(GM2)!]), /NCT04221451 \(Phase 3, terminated: "Discontinued based on the absence of positive trends on clinical endpoints", results posted\)/);
  assert.doesNotMatch(trialSentence(readTrial(study("NCT05206773", "PERIDOT", "ACTIVE_NOT_RECRUITING", ["PHASE3"], "2025-12-17"))!, NOW), /due 2025/, "a date already past is not due");
});

test("an owner and the rest of the question are read apart", () => {
  assert.deepEqual(ownerAsk("Will AstraZeneca's ovarian cancer trial succeed?"), { sponsor: "AstraZeneca", about: "ovarian cancer trial succeed" });
  assert.equal(ownerAsk("Will Corvivo Cardiovascular's trial meet endpoints?")?.sponsor, "Corvivo Cardiovascular");
  assert.equal(ownerAsk("Will Alligator Bioscience AB's trial show efficacy?")?.sponsor, "Alligator Bioscience");
  assert.equal(ownerAsk("What does research say about creatine?"), null);
  assert.equal(ownerAsk("Will Australia's prime minister resign?"), null);
  assert.equal(searchNames("Will Debiopharm's Debio 4126 treat Acromegaly?")[0], "Debio 4126");
  assert.equal(shortFinding("Moderate exercise lowered the risk of fibrillation (HR 0.8, 95% CI 0.7 to 0.9) in men over fifty."), "Moderate exercise lowered the risk of fibrillation in men over fifty.");
});

async function served(reply: (u: URL) => unknown, run: (asked: string[]) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (u: string | URL) => {
    asked.push(String(u));
    const body = reply(new URL(String(u)));
    return body ? Response.json(body) : new Response("{}", { status: 404 });
  }) as typeof fetch;
  try { await run(asked); } finally { globalThis.fetch = real; }
}

test("a company's drug is asked for in the registry's sponsor field, the running trial leads and the stopped one is told", async () => {
  await served((u) => u.host === "clinicaltrials.gov" ? { totalCount: 2, studies: [GM2, FACET] } : u.host === "www.ebi.ac.uk" ? { resultList: { result: [] } } : null, async (asked) => {
    const r = await answerResearch("Will Sanofi's venglustat trial show efficacy?");
    assert.ok(asked.some((u) => u.includes("query.spons=Sanofi&query.term=venglustat")));
    assert.equal(r.brief, "No result yet: Phase 3 trial NCT08007818 is recruiting, due 2029-02.");
    assert.match(r.reason, /Also registered: NCT04221451 \(Phase 3, terminated/);
  });
});

test("an owner named with nothing else is answered from its own trials", async () => {
  await served((u) => u.host === "clinicaltrials.gov" ? { totalCount: 5, studies: [study("NCT05742906", "Cor TRICUSPID ECM Valve Replacement", "RECRUITING", ["NA"], "2027-12-30", { sponsor: "Corvivo Cardiovascular, Inc." })] } : null, async (asked) => {
    const r = await answerResearch("Will Corvivo Cardiovascular's trial meet its endpoint?");
    assert.ok(asked[0]!.includes("query.spons=Corvivo%20Cardiovascular&sort"));
    assert.equal(r.brief, "No result yet: study NCT05742906 is recruiting, due 2027-12.");
    assert.match(r.answer!, /lists 5 registered trials/);
  });
});

test("outside medicine a source that shares one word with the question is not evidence", async () => {
  const paper = (title: string): unknown => ({ resultList: { result: [{ id: "1", source: "MED", title, pubYear: "2026", abstractText: "Results suggest that the procedure works well in most of the settings tested here." }] } });
  await served((u) => u.host === "www.ebi.ac.uk" ? paper("Moderated Nonlinear Factor Analysis with Item Covariates") : u.host === "clinicaltrials.gov" ? { totalCount: 0, studies: [] } : null, async () => {
    const r = await answerResearch("Which US public companies recently disclosed a material cybersecurity incident in an SEC 8-K Item 1.05 filing?");
    assert.equal(r.verdict, "no_evidence");
    assert.match(r.reason, /news or web search/);
  });
  await served((u) => u.host === "www.ebi.ac.uk" ? paper("Implementation Barriers to Cervical Cancer Screening in South Delhi") : u.host === "clinicaltrials.gov" ? { totalCount: 0, studies: [] } : null, async () => {
    assert.notEqual((await answerResearch("what is the situation in delhi")).citations[0]?.title, "Implementation Barriers to Cervical Cancer Screening in South Delhi");
  });
});
