import { test } from "node:test";
import assert from "node:assert/strict";
import { served } from "../src/envelope";
import { sanctionsSentence } from "../src/sanctions-answer";

const LISTS = [{ list: "OFAC SDN", entries: 19630 }, { list: "UK Sanctions List", entries: 6475 }];
const base = { checked_at: "t", licensing: { x: 1 }, receipt: { id: "r" }, reason: "long", confidence: 0.85, lists: ["OFAC SDN"], lists_checked: LISTS };

test("a name that is not listed is served whole, with the sentence as answer and summary", () => {
  const b = { ...base, answer: "No match: ...", matched: false, name: "Kraken", subject: "Kraken", subject_type: "company", verdict: "no_match", matches: [] };
  const sentence = 'No match for "Kraken" was found on the OFAC SDN and UK lists, screened against 26105 records. This does not rule out other sanctions or watch lists.';
  assert.deepEqual(served("/sanctions-screen", b), { ...b, answer: sentence, summary: sentence });
});

test("the sentence says match or possible match as the verdict does, with the identity caveat", () => {
  const hit = { list: "OFAC SDN", name: "BOUT, Viktor", matched_name: "BOUT, Viktor", type: "individual", programs: ["DRCONGO"], score: 0.95 };
  const exact = { ...base, matched: true, name: "Lazarus Group", subject: "Lazarus Group", verdict: "match", matches: [{ ...hit, matched_name: "LAZARUS GROUP", programs: ["DPRK3"], type: "entity", score: 1 }] };
  assert.equal(sanctionsSentence(exact), '"Lazarus Group" is a match for "LAZARUS GROUP" (entity) on the US Treasury OFAC Specially Designated Nationals (SDN) list under the program DPRK3, screened against 26105 records, match score 1. A name match alone does not establish identity. This does not rule out other sanctions or watch lists.');
  const fuzzy = { ...base, matched: true, name: "Viktor Bout", subject: "Viktor Bout", verdict: "match", matches: [hit] };
  assert.match(sanctionsSentence(fuzzy) ?? "", /is a match for "BOUT, Viktor" \(individual\) .*score 0\.95\./);
  assert.match(sanctionsSentence({ ...fuzzy, verdict: "possible_match" }) ?? "", /a possible match/);
});

test("a wallet match keeps its own sentence and a clear wallet gets the OFAC wording", () => {
  const w = { ...base, answer: "Match: wallet 0xabc is listed by OFAC as a digital currency address of LAZARUS GROUP.", matched: true, name: "0xabc", subject: "0xabc", subject_type: "wallet", verdict: "match", matches: [{ list: "OFAC SDN" }] };
  assert.equal((served("/sanctions-screen", w) as { answer: string }).answer, w.answer);
  assert.match(sanctionsSentence({ ...w, matched: false, verdict: "no_match", matches: [] }) ?? "", /^No match for wallet 0xabc was found among the digital currency addresses on the OFAC SDN list\./);
});

test("error and unknown answers, and bodies without a result, are served whole", () => {
  const e = { ...base, answer: "x", matched: false, name: "n", verdict: "unknown", error: "list_unavailable" };
  assert.deepEqual(served("/sanctions-screen", e), e);
  const odd = { ...base, answer: "x", matched: true, name: "n", subject: "n", verdict: "match", matches: [] };
  assert.deepEqual(served("/sanctions-screen", odd), odd);
});

test("a possible match says why: a differing birth year, or a partial name; several programs are plural", () => {
  const hit = { list: "OFAC SDN", name: "PUTIN, Vladimir", matched_name: "PUTIN, Vladimir", type: "individual", programs: ["UKRAINE-EO13661", "RUSSIA-EO14024"], score: 1, dob_check: "differs", dob_years: [1952] };
  const s = sanctionsSentence({ ...base, matched: true, name: "Putin", subject: "Putin", dob_year: 1990, verdict: "possible_match", matches: [hit] }) ?? "";
  assert.match(s, /a possible match/);
  assert.match(s, /under the programs UKRAINE-EO13661, RUSSIA-EO14024/);
  assert.match(s, /but its listed birth year 1952 differs from 1990/);
  const partial = sanctionsSentence({ ...base, matched: true, name: "Zeus", subject: "Zeus", verdict: "possible_match", matches: [{ ...hit, dob_check: "not_given", score: 0.62 }] }) ?? "";
  assert.match(partial, /on part of the listed name only/);
});

test("a name screen over the UK and EU lists carries their licence notices; a wallet screen does not", () => {
  const b = { ...base, answer: "x", matched: false, name: "Kraken", subject: "Kraken", subject_type: "company", verdict: "no_match", matches: [], lists: ["OFAC SDN", "UK Sanctions List", "EU Financial Sanctions Consolidated List"] };
  const lean = served("/sanctions-screen", b) as { attribution?: string };
  assert.match(lean.attribution ?? "", /Open Government Licence v3\.0.*CC BY 4\.0/);
  const w = { ...b, subject_type: "wallet", name: "0xabc", subject: "0xabc" };
  assert.equal((served("/sanctions-screen", w) as { attribution?: string }).attribution, undefined);
});

test("a match on several lists names each of them; one whose birth year differs is left out", () => {
  const hit = { list: "OFAC SDN", name: "PUTIN, Vladimir", matched_name: "PUTIN, Vladimir", type: "individual", programs: ["X"], score: 1, dob_check: "not_given" };
  const s = sanctionsSentence({ ...base, matched: true, name: "Vladimir Putin", subject: "Vladimir Putin", verdict: "match",
    matches: [hit, { ...hit, list: "UK Sanctions List" }, { ...hit, list: "EU Financial Sanctions Consolidated List", dob_check: "differs" }] }) ?? "";
  assert.match(s, /Entries of that name are also on the UK Sanctions List \(FCDO\)\. A name match alone/);
});
