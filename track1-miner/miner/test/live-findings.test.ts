import { test } from "node:test";
import assert from "node:assert/strict";
import { leadSentence } from "../src/envelope";
import { trialListAnswer, trialListAsked } from "../src/trial-list";
import type { Trial } from "../src/trial-record";

// Each of these was found by asking production 300 routed questions on 2026-12-26.

test("a headline of two sentences is not cut at its own question mark", () => {
  const s = "\"Was Kmart hacked? Customer names and orders exposed\" (Nacionale, 18 December 2026) and \"Kmart data reached\" (Business Upturn, 20 December 2026) are the most relevant current reports. Source: Google News search.";
  assert.match(leadSentence(s), /are the most relevant current reports\.$/);
  assert.equal(leadSentence("\"Was Kmart hacked?\" (Nacionale, 18 December) is the latest report. More follows."), "\"Was Kmart hacked?\" (Nacionale, 18 December) is the latest report.");
  assert.equal(leadSentence("He said \"It is done.\" Then he left."), "He said \"It is done.\"");
  assert.equal(leadSentence("A 5\" pipe. It fits."), "A 5\" pipe.");
});

test("a request for trials is a list from the registry, those that name the subject first", () => {
  assert.deepEqual(trialListAsked("Find clinical trials for CRISPR"), { about: "CRISPR", recruiting: false });
  assert.deepEqual(trialListAsked("Which recruiting trials for sickle cell disease?"), { about: "sickle cell disease", recruiting: true });
  assert.equal(trialListAsked("Will Merck's trial NCT04375800 succeed?"), null);
  assert.equal(trialListAsked("What studies show about coffee and sleep"), null);
  const t = (id: string, title: string): Trial => ({ id, title, status: "recruiting", phase: "Phase 1", completion: "2028-01", conditions: [] });
  const r = trialListAnswer("x", { about: "CRISPR", recruiting: false }, 141, [t("NCT1", "Multi-omics of gammopathies"), t("NCT2", "CRISPR-edited T cells in lymphoma")]);
  assert.deepEqual(r.trials.map((x) => x.id), ["NCT2"]);
  assert.match(r.answer!, /^ClinicalTrials\.gov lists 141 registered studies for "CRISPR", including NCT2 \(Phase 1, recruiting\)\.$/);
});

test("a question counting the trials of a subject asks the registry, and a filtered count does not", () => {
  assert.deepEqual(trialListAsked("How many clinical trials study semaglutide for obesity?"), { about: "semaglutide for obesity", recruiting: false });
  assert.deepEqual(trialListAsked("How many recruiting trials are there for sickle cell disease?"), { about: "sickle cell disease", recruiting: true });
  assert.equal(trialListAsked("How many phase 3 trials study semaglutide?"), null);
  assert.equal(trialListAsked("How many trials of semaglutide were completed in 2024?"), null);
});

test("other wordings of a trial count and of a DOI question are read", async () => {
  assert.deepEqual(trialListAsked("How many clinical trials are studying CAR-T therapy?"), { about: "CAR-T therapy", recruiting: false });
  const { paperTitle } = await import("../src/papers");
  assert.equal(paperTitle("What's the DOI for \"Array programming with NumPy\"?"), "Array programming with NumPy");
});
