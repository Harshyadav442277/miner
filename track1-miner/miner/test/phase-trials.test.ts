import { test } from "node:test";
import assert from "node:assert/strict";
import { phaseQuery, phaseTrialsAnswer, phaseTrialsAsked } from "../src/phase-trials";
import { answerResearch, topicOf } from "../src/research";
import type { Trial } from "../src/trial-record";

// "What phase 3 trials have tested tirzepatide for obstructive sleep apnea?" searched for the word "tested" too, missed the completed
// Phase 3 trial NCT05412004 and was answered "No phase 3 trials ... have been completed" (production, 2026-12-28).

test("a question for the trials of a phase gives its subject, phase and status", () => {
  for (const [q, words, phases, status] of [
    ["What phase 3 trials have tested tirzepatide for obstructive sleep apnea?", "tirzepatide obstructive sleep apnea", ["3"], null],
    ["Which completed phase II trials evaluated psilocybin for depression?", "psilocybin depression", ["2"], "completed"],
    ["Are there any phase 3 trials of finerenone in type 1 diabetes?", "finerenone type 1 diabetes", ["3"], null],
    ["List recruiting phase 1/2 studies of base editing in sickle cell disease", "base editing sickle cell disease", ["1", "2"], "under way"],
    ["Which trials of olezarsen are in phase 3?", "olezarsen", ["3"], null],
  ] as const) assert.deepEqual(phaseTrialsAsked(q), { words, phases, status }, q);
  assert.equal(phaseTrialsAsked("How many phase 3 trials study semaglutide?")?.count, true);
});

test("a question about one trial, a year or a result is not a list", () => {
  for (const q of ["What did the phase 3 trial of donanemab find?", "Which phase 3 trials of lecanemab failed?", "What phase 3 trials of semaglutide started in 2025?", "Did the phase 3 trials of aducanumab succeed?",
    "What is a phase 3 trial?", "What are phase 3 trials?", "Which phase 3 trials cover NCT04375800?"]) assert.equal(phaseTrialsAsked(q), null, q);
});

test("the registry is asked by its phase and status fields", () => {
  assert.equal(decodeURIComponent(phaseQuery({ words: "psilocybin", phases: ["2", "3"], status: "completed" })), "query.term=psilocybin&filter.advanced=AREA[Phase]PHASE2 OR AREA[Phase]PHASE3&filter.overallStatus=COMPLETED&pageSize=50");
});

const trial = (id: string, title: string, phase: string, status: string, more: Partial<Trial> = {}): Trial => ({ id, title, phase, status, completion: null, conditions: [], ...more });

test("the phase asked and the subject come first, and a title holding only a code still counts", () => {
  const ask = phaseTrialsAsked("What phase 3 trials tested luspatercept in anemia?")!;
  const r = phaseTrialsAnswer("s", ask, 3, [trial("NCT1", "Luspatercept in anemia", "Phase 2/3", "recruiting"), trial("NCT2", "A study of something else", "Phase 3", "completed"),
    trial("NCT3", "ACE-536 in anemia", "Phase 3", "completed", { interventions: ["ACE-536", "Luspatercept"] })]);
  assert.deepEqual(r.trials.map((t) => t.id), ["NCT3", "NCT1"]);
  assert.match(r.answer!, /^ClinicalTrials\.gov lists 3 Phase 3 trials matching "luspatercept anemia", the closest being NCT3 \(Phase 3, completed\)/);
});

test("nothing returned is said of the search, not of the world", () => {
  const r = phaseTrialsAnswer("s", { words: "x y", phases: ["3"], status: null }, 0, []);
  assert.equal(r.verdict, "no_evidence");
  assert.match(r.reason, /does not show that no such trial exists/);
});

test("how a trial was run is not searched for", async (t) => {
  assert.equal(topicOf("tirzepatide been tested in phase 3 trials for sleep apnea"), "tirzepatide sleep apnea");
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = (async (u: string) => {
    assert.match(String(u), /query\.term=tirzepatide%20obstructive%20sleep%20apnea&filter\.advanced=AREA/);
    return Response.json({ totalCount: 1, studies: [{ protocolSection: { identificationModule: { nctId: "NCT05412004", briefTitle: "Obstructive Sleep Apnea Master Protocol GPIF: A Study of Tirzepatide" }, designModule: { phases: ["PHASE3"] }, statusModule: { overallStatus: "COMPLETED" } } }] });
  }) as unknown as typeof fetch;
  const r = await answerResearch("What phase 3 trials have tested tirzepatide for obstructive sleep apnea?");
  assert.deepEqual([r.verdict, r.trials[0]?.id, r.trials[0]?.status], ["evidence", "NCT05412004", "completed"]);
});
