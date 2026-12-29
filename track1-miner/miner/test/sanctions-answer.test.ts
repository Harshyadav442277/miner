import { test } from "node:test";
import assert from "node:assert/strict";
import { served } from "../src/envelope";
import { sanctionsSentence } from "../src/sanctions-answer";

const LISTS = [{ list: "OFAC SDN", entries: 19630 }, { list: "UK Sanctions List", entries: 6475 }];
const base = { checked_at: "t", licensing: { x: 1 }, receipt: { id: "r" }, reason: "long", confidence: 0.85, lists: ["OFAC SDN"], lists_checked: LISTS };

type Served = Record<string, unknown> & { answer: string };
const LONG = 'No match: "Kraken" does not closely match any name or alias on these lists. Screened against OFAC SDN (published 2026-12-17, 19,630 entries) and UK Sanctions List (generated 2026-12-23, 6,475 entries), names and aliases.';

test("a name that is not listed: the decision first, each list named once, no fact said twice", () => {
  const near = { list: "UK Sanctions List", id: "1", name: "KRAKEM", matched_name: "KRAKEM", type: "entity", programs: [], score: 0.85, dob_years: [], dob_check: "not_given", nationalities: [], listed_on: null, url: null };
  const b = { ...base, reason: LONG, lists_checked: LISTS.map((l, i) => ({ ...l, published: ["2026-12-17", "2026-12-23"][i] })), answer: "No match: ...", matched: false, match_score: 0, name: "Kraken", subject: "Kraken", subject_type: null, dob_year: null, verdict: "no_match", matches: [], closest: near };
  const out = served("/sanctions-screen", b, true) as Served;
  assert.equal(out.answer, 'No match: "Kraken" was not found on the US Treasury OFAC SDN or UK lists (26,105 records, lists dated 2026-12-17 to 2026-12-23). No other list was screened.');
  assert.deepEqual(Object.keys(out).slice(0, 5), ["answer", "matched", "verdict", "confidence", "match_score"]);
  assert.deepEqual(out.closest, { name: "KRAKEM", list: "UK Sanctions List", score: 0.85 });
  assert.equal(out.reason, 'No match: "Kraken" does not closely match any name or alias on these lists.', "the editions are in lists_checked");
  assert.deepEqual(out.lists_checked, b.lists_checked);
  assert.deepEqual(out.receipt, { id: "r" });
  for (const k of ["summary", "subject_type", "dob_year"]) assert.ok(!(k in out), k);
});

test("the sentence says match or possible match as the verdict does, with the identity caveat", () => {
  const hit = { list: "OFAC SDN", id: "8279", name: "BOUT, Viktor", matched_name: "BOUT, Viktor", type: "individual", programs: ["DRCONGO"], score: 0.95 };
  const exact = { ...base, matched: true, name: "Lazarus Group", subject: "Lazarus Group", verdict: "match", matches: [{ ...hit, id: "27307", matched_name: "LAZARUS GROUP", programs: ["DPRK3"], type: "entity", score: 1 }] };
  assert.equal(sanctionsSentence(exact), 'Match: "Lazarus Group" matches "LAZARUS GROUP" on the US Treasury OFAC SDN list (entity; program DPRK3; reference 27307; score 1). A name match alone does not establish identity.');
  const fuzzy = { ...base, matched: true, name: "Viktor Bout", subject: "Viktor Bout", verdict: "match", matches: [hit] };
  assert.match(sanctionsSentence(fuzzy) ?? "", /^Match: "Viktor Bout" matches "BOUT, Viktor" .*score 0\.95\)\./);
  assert.match(sanctionsSentence({ ...fuzzy, verdict: "possible_match" }) ?? "", /^Possible match, needs review: .*neither a confirmed match nor a clearance\.$/);
});

test("on a hit closest is the leading entry in short, and empty fields of a listing are left out", () => {
  const hit = { list: "OFAC SDN", id: "8279", name: "BOUT, Viktor", matched_name: "BOUT, Viktor", type: "individual", programs: ["DRCONGO"], score: 0.95, dob_years: [1967], dob_check: "not_given", nationalities: [], listed_on: null, url: "u" };
  const out = served("/sanctions-screen", { ...base, matched: true, name: "Viktor Bout", subject: "Viktor Bout", verdict: "match", matches: [hit], closest: hit }, true) as Served;
  assert.deepEqual(out.closest, { name: "BOUT, Viktor", list: "OFAC SDN", score: 0.95 });
  assert.deepEqual(out.matches, [{ list: "OFAC SDN", id: "8279", name: "BOUT, Viktor", type: "individual", programs: ["DRCONGO"], score: 0.95, dob_years: [1967], url: "u" }]);
});

test("a wallet match keeps its own sentence and a clear wallet gets the OFAC wording", () => {
  const w = { ...base, answer: "Match: wallet 0xabc is listed by OFAC as a digital currency address of LAZARUS GROUP.", matched: true, name: "0xabc", subject: "0xabc", subject_type: "wallet", verdict: "match", matches: [{ list: "OFAC SDN" }] };
  assert.equal((served("/sanctions-screen", w, true) as { answer: string }).answer, w.answer);
  assert.match(sanctionsSentence({ ...w, matched: false, verdict: "no_match", matches: [] }) ?? "", /^No match: wallet 0xabc is not among the digital currency addresses on the OFAC SDN list\. An unlisted wallet can still belong/);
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
  assert.match(s, /^Possible match/);
  assert.match(s, /programs UKRAINE-EO13661, RUSSIA-EO14024/);
  assert.match(s, /but its listed birth year 1952 differs from 1990/);
  const partial = sanctionsSentence({ ...base, matched: true, name: "Zeus", subject: "Zeus", verdict: "possible_match", matches: [{ ...hit, dob_check: "not_given", score: 0.62 }] }) ?? "";
  assert.match(partial, /on part of the listed name only/);
});

test("a name screen over the UK and EU lists carries their licence notices; a wallet screen does not", () => {
  const b = { ...base, answer: "x", matched: false, name: "Kraken", subject: "Kraken", subject_type: "company", verdict: "no_match", matches: [], lists_checked: [...LISTS, { list: "EU Financial Sanctions Consolidated List", entries: 8009 }] };
  const lean = served("/sanctions-screen", b, true) as { attribution?: string };
  assert.match(lean.attribution ?? "", /Open Government Licence v3\.0.*CC BY 4\.0/);
  const w = { ...b, subject_type: "wallet", name: "0xabc", subject: "0xabc" };
  assert.equal((served("/sanctions-screen", w, true) as { attribution?: string }).attribution, undefined);
});

test("a match on several lists names each of them; one whose birth year differs is named for review only", () => {
  const hit = { list: "OFAC SDN", name: "PUTIN, Vladimir", matched_name: "PUTIN, Vladimir", type: "individual", programs: ["X"], score: 1, dob_check: "not_given" };
  const s = sanctionsSentence({ ...base, matched: true, name: "Vladimir Putin", subject: "Vladimir Putin", verdict: "match",
    matches: [hit, { ...hit, list: "UK Sanctions List" }, { ...hit, list: "EU Financial Sanctions Consolidated List", dob_check: "differs" }] }) ?? "";
  assert.match(s, /, and the UK list\. To review: "PUTIN, Vladimir" on the EU financial sanctions list \(its birth year differs\)\. A name match alone/);
});

test("the default answer is short: the decision, the scored fields, one entry, the credit and `summary`; detail=full is whole", () => {
  const hits = [1, 2].map((i) => ({ list: "EU Financial Sanctions Consolidated List", id: `EU.${i}`, name: "Zorvexa Trading", type: "entity", programs: ["X"], score: 1 }));
  const b = { ...base, matched: true, match_score: 1, name: "Zorvexa Trading", subject: "Zorvexa Trading", verdict: "match", matches: hits, closest: hits[0], lists_not_checked: [],
    lists_checked: [...LISTS, { list: "EU Financial Sanctions Consolidated List", entries: 8009 }] };
  const out = served("/sanctions-screen", b) as Record<string, unknown>;
  assert.deepEqual(Object.keys(out), ["answer", "matched", "name", "verdict", "checked_at", "lists_checked", "lists_not_checked", "lists", "match_score", "matches", "closest", "summary", "attribution"]);
  assert.equal(out.summary, out.answer);
  assert.deepEqual(out.matches, [{ list: hits[0]!.list, id: "EU.1", name: "Zorvexa Trading", score: 1 }]);
  assert.deepEqual(out.closest, { name: "Zorvexa Trading", list: hits[0]!.list, score: 1 });
  assert.deepEqual(out.lists_checked, b.lists_checked);
  assert.ok(!("reason" in out) && !("receipt" in out), "the rest stays under detail=full");
  const full = served("/sanctions-screen", b, true) as Record<string, unknown>;
  assert.ok("lists_checked" in full && "reason" in full && "receipt" in full);
});

test("a clear screen by default names the lists read, and the nearest name or null when none came near", () => {
  const b = { ...base, answer: "x", matched: false, match_score: 0, name: "Kraken", subject: "Kraken", verdict: "no_match", matches: [], lists_not_checked: [] };
  for (const [closest, shown] of [[{ name: "KRAKEN LTD", matched_name: "KRAKEM", list: "OFAC SDN", score: 0.8, id: "1" }, { name: "KRAKEM", list: "OFAC SDN", score: 0.8 }], [null, null]]) {
    const out = served("/sanctions-screen", { ...b, closest }) as Record<string, unknown>;
    assert.equal(Object.keys(out)[0], "answer");
    assert.deepEqual(out.closest, shown);
    assert.deepEqual(out.lists_checked, LISTS);
  }
});

test("an unknown screen is never cut", () => {
  const b = { ...base, matched: null, verdict: "unknown", name: "Kraken", answer: "x" };
  assert.deepEqual(served("/sanctions-screen", b), b);
});

test("the short entry carries the alias that matched beside the entry's primary name", () => {
  // "Mohammed Ali" matched an alias of the entry headed "ALI KONY", and the default answer showed only that (2026-12-28).
  const hit = { list: "UN Security Council Consolidated", id: "CFi.010", name: "ALI KONY", matched_name: "Ali Mohammed", type: "individual", programs: ["CAR"], score: 1 };
  const b = { ...base, matched: true, match_score: 1, name: "Mohammed Ali", subject: "Mohammed Ali", verdict: "possible_match", matches: [hit], lists_not_checked: [] };
  const out = served("/sanctions-screen", b) as { matches: unknown };
  assert.deepEqual(out.matches, [{ list: hit.list, id: "CFi.010", name: "ALI KONY", matched_name: "Ali Mohammed", score: 1 }]);
  // A wallet's matched "name" is the address, which the answer already gives as `name`.
  const address = `0x${"7f".repeat(20)}`;
  const wallet = { ...b, verdict: "match", name: address, subject: address, subject_type: "wallet", answer: "Match: wallet ...", matches: [{ ...hit, matched_name: address }] };
  assert.equal("matched_name" in (served("/sanctions-screen", wallet) as { matches: object[] }).matches[0]!, false);
});
