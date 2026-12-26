import { test } from "node:test";
import assert from "node:assert/strict";
import { bestTrial, hnStories, storyTerms, trialAsk, trialRecord } from "../src/web-registers";
import { approvalAsk, approvalFact, expansionAsk, expansionFact } from "../src/fda";
import { dayAsked, rateAsked, rateAnswer, referenceRate } from "../src/web-records";
import { webSearch } from "../src/websearch";
import { openGate } from "./licence-fixtures";

openGate("google-news");

// Questions the network sent to WEB_SEARCH, 20-26 December 2026, and records as the registers returned them, trimmed.
const study = (id: string, title: string, status: string, sponsor: string, phases: string[], date: string, o: { type?: string; results?: boolean; drugs?: string[] } = {}) => ({
  hasResults: o.results ?? false,
  protocolSection: { identificationModule: { nctId: id, briefTitle: title }, statusModule: { overallStatus: status, primaryCompletionDateStruct: { date, type: o.type ?? "ESTIMATED" } },
    sponsorCollaboratorsModule: { leadSponsor: { name: sponsor } }, designModule: { phases }, conditionsModule: { conditions: [] }, armsInterventionsModule: { interventions: (o.drugs ?? []).map((name) => ({ name })) } } });
const RSV = study("NCT06851806", "Study of Palivizumab in Children With High Risk of Severe Respiratory Syncytial Virus (RSV) Disease", "ACTIVE_NOT_RECRUITING", "AstraZeneca", ["NA"], "2027-02-28");
const PULSE = study("NCT06393920", "PulseSelect PFA Global Registry", "ACTIVE_NOT_RECRUITING", "Medtronic Cardiac Ablation Solutions", [], "2028-09");
const MASH = study("NCT07325526", "A Study to Test Whether BI 3802876 is Tolerated in People With Liver Cirrhosis (MASH)", "RECRUITING", "Boehringer Ingelheim", ["PHASE2"], "2027-08-05");
const APALUTAMIDE = study("NCT01946204", "A Study of Apalutamide (ARN-509) in Men With Prostate Cancer", "ACTIVE_NOT_RECRUITING", "Aragon Pharmaceuticals, Inc.", ["PHASE3"], "2017-05-19", { type: "ACTUAL", results: true, drugs: ["Apalutamide"] });
const NOW = new Date("2026-12-26T12:00:00Z");

async function serve<T>(route: (u: URL) => unknown, run: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    const body = route(new URL(String(input)));
    if (body === undefined) return new Response("{}", { status: 404 });
    if (typeof body === "number") return new Response("", { status: body });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = real; }
}
const trials = (...list: unknown[]) => (u: URL): unknown => (u.hostname === "clinicaltrials.gov" ? { totalCount: list.length, studies: list } : undefined);

test("a question about a trial is recognised, one about a court or a price is not", () => {
  assert.equal(trialAsk("Will AstraZeneca's RSV trial NCT06851806 be completed?")?.nct, "NCT06851806");
  assert.deepEqual(trialAsk("Will Haisco Pharmaceutical's prostate cancer drug succeed?")?.terms, ["Haisco", "prostate", "cancer"]);
  assert.deepEqual(trialAsk("Will dostarlimab trial show positive results?")?.names, ["dostarlimab"]);
  assert.equal(trialAsk("Will Medtronic's PulseSelect registry complete enrollment?")?.about, "enrolled");
  for (const q of ["Will Amazon settle the pregnant workers lawsuit trial?", "Will the Musk v. OpenAI trial jury return a verdict that succeeds?", "Will Coinbase stock drop after hack?", "Will Rust 1.102.0 be released by March?"]) assert.equal(trialAsk(q), null, q);
});

test("the trial's own record answers what was asked, and never predicts its outcome", async () => {
  const done = await serve(trials(RSV), () => trialRecord("Will AstraZeneca's RSV trial NCT06851806 be completed?"));
  assert.match(done!.reason, /^Not completed yet: AstraZeneca's trial NCT06851806, .* is under way and has closed recruitment, with primary completion expected in February 2027, and no results are posted, per ClinicalTrials\.gov\./);
  assert.ok(done!.brief.length <= 80, done!.brief);
  const open = await serve(trials(PULSE, MASH), () => trialRecord("Boehringer Ingelheim MASH trial recruiting?"));
  assert.match(open!.reason, /^Yes, it is recruiting now: Boehringer Ingelheim's phase 2 trial NCT07325526/);
  const closed = await serve(trials(PULSE), () => trialRecord("Will Medtronic's PulseSelect registry complete enrollment?"));
  assert.match(closed!.reason, /^Yes, enrollment has closed: Medtronic Cardiac Ablation Solutions' trial NCT06393920/);
  const outcome = await serve(trials(MASH), () => trialRecord("Will Boehringer Ingelheim's MASH trial succeed?"));
  assert.match(outcome!.reason, /^Not known yet: .*Its outcome cannot be stated before results are reported\./);
});

test("a trial that carries only the sponsor's name is not the one asked about", () => {
  const ask = trialAsk("Will Medtronic's Parkinson adaptive stimulation trial succeed?")!;
  assert.equal(bestTrial([PULSE], ask), null);
  const equals = [study("NCT1", "Dostarlimab in Penile Carcinoma", "RECRUITING", "Moffitt", ["PHASE2"], "2028-06"), study("NCT2", "Dostarlimab vs Placebo", "RECRUITING", "GlaxoSmithKline", ["PHASE3"], "2028-02")];
  assert.equal(bestTrial(equals, trialAsk("Will dostarlimab trial show positive results?")!)?.protocolSection?.identificationModule?.nctId, "NCT2", "the most advanced trial among equals");
});

const CAMZYOS = { application_number: "NDA214998", sponsor_name: "BRISTOL", products: [{ brand_name: "CAMZYOS", marketing_status: "Prescription", active_ingredients: [{ name: "MAVACAMTEN" }] }],
  submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20220428" }, { submission_type: "SUPPL", submission_status: "AP", submission_status_date: "20230615", submission_class_code: "EFFICACY" },
    { submission_type: "SUPPL", submission_status: "AP", submission_status_date: "20260930", submission_class_code: "EFFICACY" }, { submission_type: "SUPPL", submission_status: "AP", submission_status_date: "20261101", submission_class_code: "LABELING" }] };

test("an added use is read from the register's efficacy supplements", () => {
  for (const q of ["Will CAMZYOS be approved for new indications?", "Will CAMZYOS gain further FDA approval?", "Will CAMZYOS receive expanded FDA approval?", "Will CAMZYOS see new indications?"]) assert.deepEqual(expansionAsk(q)?.words, ["camzyos"], q);
  assert.equal(expansionAsk("Will Camzyos face new competitors?"), null);
  const f = expansionFact([CAMZYOS], ["camzyos"], "CAMZYOS")!;
  assert.match(f.reason, /^CAMZYOS by BRISTOL \(NDA214998\) was first approved by the FDA on 28 April 2022, and has since had 2 efficacy supplements approved, the latest on 30 September 2026/);
  const none = expansionFact([{ ...CAMZYOS, submissions: CAMZYOS.submissions.slice(0, 1) }], ["camzyos"], "CAMZYOS")!;
  assert.match(none.reason, /shows no efficacy supplement approved since/);
});

test("'receive approval for X' names the product after 'for', and a disease there gets no fact", () => {
  const ask = approvalAsk("Will Hetero Labs Ltd V receive FDA approval for Avanafil?")!;
  assert.deepEqual(ask.product, ["avanafil"]);
  const avanafil = { application_number: "ANDA209302", sponsor_name: "HETERO LABS LTD V", submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20240614" }], products: [{ brand_name: "AVANAFIL", active_ingredients: [{ name: "AVANAFIL" }] }] };
  assert.match(approvalFact([avanafil], ask.words, ask.phrase, ask.product)!, /AVANAFIL by HETERO LABS LTD V, application ANDA209302, was approved on 2024-06-14/);
  const disease = approvalAsk("Will Camzyos receive approval for hypertension?")!;
  assert.equal(approvalFact([CAMZYOS], disease.words, disease.phrase, disease.product), null);
});

test("a central bank's rate on a named day, with the change that set it", async () => {
  const q = "What is the Federal Reserve's target range for the federal funds rate on 24 December 2026, and on which date did the latest change take effect? Give the range in percent, the date and the source.";
  assert.equal(dayAsked(q, NOW), "2026-12-24");
  assert.equal(rateAsked(q, NOW), "US");
  assert.equal(rateAsked("What will the Fed rate be on 24 December 2027?", NOW), null);
  assert.equal(rateAsked("What was the Fed rate in 2008?", NOW), null);
  const row = (effectiveDate: string, from: number) => ({ effectiveDate, targetRateFrom: from, targetRateTo: from + 0.25 });
  const a = await serve((u) => (u.hostname === "markets.newyorkfed.org" ? { refRates: [row("2026-12-26", 4.25), row("2026-12-24", 4), row("2026-12-10", 4), row("2026-12-09", 3.75)] } : undefined), () => rateAnswer("US", "2026-12-24"));
  assert.match(a!.text, /^On 24 December 2026 the Federal Reserve's federal funds target range was 4\.00% to 4\.25%, raised from 3\.75% to 4\.00% as of 10 December 2026\./);
});

test("the ECB's reference rate for a day is read from the ECB; a day with none says so", async () => {
  const csv = "KEY,FREQ,TIME_PERIOD,OBS_VALUE\nK,D,2026-12-15,1.1702\nK,D,2026-12-16,1.1723";
  const ask = (q: string) => serve((u) => (u.hostname === "data-api.ecb.europa.eu" ? csv : undefined), () => referenceRate(q, NOW));
  assert.match((await ask("What was the European Central Bank euro foreign exchange reference rate for the US dollar on 16 December 2026?"))!.text, /^The ECB euro foreign exchange reference rate for the US dollar on 16 December 2026 was 1\.1723: 1 euro = 1\.1723 USD\. Source/);
  assert.match((await ask("What was the official USD/EUR euro foreign exchange reference rate published by the European Central Bank on 19 December 2026?"))!.text, /No rate is published for 19 December 2026; this is the last one before it/);
  assert.equal(await ask("What is the ECB deposit rate?"), null);
});

const day = (d: number): string => new Date(Date.now() - d * 86_400_000).toISOString();
const HITS = { hits: [{ title: "Why Tonga Is Betting on Underwater Volcano Power", url: "https://spectrum.ieee.org/tonga-offshore-geothermal", points: 90, created_at: day(3) },
  { title: "Tonga travel notes", url: "https://example.org/t", points: 400, created_at: day(2) }] };

test("a story counts only when its title carries the subject and most of the question's words", async () => {
  assert.deepEqual(storyTerms("Will Tonga harness underwater volcano power?"), ["Tonga", "harness", "underwater", "volcano", "power"]);
  const got = await serve((u) => (u.hostname === "hn.algolia.com" ? HITS : undefined), () => hnStories("Will Tonga harness underwater volcano power?"));
  assert.deepEqual(got!.map((a) => [a.title, a.source]), [["Why Tonga Is Betting on Underwater Volcano Power", "spectrum.ieee.org"]]);
  assert.equal(await serve(() => 429, () => hnStories("Will Tonga harness underwater volcano power?")), null);
});

test("web search: a refused news index is answered from Hacker News, and a trial or an unnamed approved drug from its register", async () => {
  const r = await serve((u) => (u.hostname === "news.google.com" ? 429 : u.hostname === "hn.algolia.com" ? HITS : undefined), () => webSearch("Will Tonga harness underwater volcano power?"));
  assert.equal(r.verdict, "answered");
  assert.equal(r.error, undefined);
  assert.match(r.reason, /^"Why Tonga Is Betting on Underwater Volcano Power" \(spectrum\.ieee\.org, .* Source: Hacker News search\.$/);
  const t = await serve(trials(RSV), () => webSearch("Will AstraZeneca's RSV trial NCT06851806 be completed?"));
  assert.deepEqual(t.sources, ["https://clinicaltrials.gov/study/NCT06851806"]);
  const ERLEADA = { application_number: "NDA210951", sponsor_name: "JANSSEN BIOTECH", submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20180214" }], products: [{ brand_name: "ERLEADA", active_ingredients: [{ name: "APALUTAMIDE" }] }] };
  const a = await serve((u) => (u.hostname === "api.fda.gov" ? { results: [ERLEADA] } : trials(APALUTAMIDE)(u)), () => webSearch("Will Aragon Pharmaceuticals' prostate cancer drug be approved?"));
  assert.match(a.reason, /^ERLEADA by JANSSEN BIOTECH already has FDA approval: .*14 February 2018.*Apalutamide is what trial NCT01946204 of that sponsor tests\./);
});
