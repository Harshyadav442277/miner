import { test } from "node:test";
import assert from "node:assert/strict";
import { screenSanctions } from "../src/sanctions";
import { sanctionsAnswer } from "../src/sanctions-answer";
import { askedName, asksFuture } from "../src/sanctions-asked";
import { sanctionsIntentFields } from "../src/intent-fields";
import { encodeIndex } from "../src/sanctions-index";
import type { ListedParty } from "../src/sanctions-lists";
import { fiveReads } from "./sanctions-fixtures";

// Production, 2026-12-26: "Is Gazprombank likely to face additional sanctions?" screened "Gazprombank likely" and cleared it,
// "Will ASML face new sanctions?" was refused, "SUEX" was cleared beside a listed suex.io, and a question about one list
// led with another list's entry.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "entity", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const reads = fiveReads();
reads[0]!.parties.push(party("17016", "GAZPROMBANK JOINT STOCK COMPANY", { aliases: ["GAZPROMBANK"] }),
  party("33151", "SUEX OTC, S.R.O.", { aliases: ["suex.io"] }));
reads[0]!.parties.push(party("py", "PYTHON", { type: "vessel" }), party("ru", "RUST CLOSED JOINT-STOCK COMPANY", { aliases: ["RUST"] }));
reads[1]!.parties.push(party("30951", "SEMICONDUCTOR MANUFACTURING INTERNATIONAL CORPORATION", { list: "OFAC Consolidated (non-SDN)" }));
reads[1]!.parties.push(party("30947", "HUAWEI TECHNOLOGIES CO., LTD.", { list: "OFAC Consolidated (non-SDN)" }));
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
const original = globalThis.fetch;
globalThis.fetch = (async (url: string) => String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
test.after(() => { globalThis.fetch = original; });

const served = async (q: string) => sanctionsAnswer({ ...sanctionsIntentFields(await screenSanctions(q, "")), checked_at: "2026-12-26T00:00:00Z" });

test("a word about the future beside a listed name does not clear it", async () => {
  for (const q of ["Is Gazprombank likely to face additional sanctions in 2027?", "Is Gazprombank expected to be sanctioned?",
    "Did OFAC sanction Gazprombank?", "We think Gazprombank likely faces more sanctions, what do you see?"]) {
    const r = await screenSanctions(q);
    assert.ok(r.verdict === "match" || r.verdict === "possible_match", `${q} ${r.verdict}`);
    assert.equal(r.closest!.id, "17016", q);
  }
});

test("a listed organisation named in wording that is not about sanctions is left for review, not cleared", async () => {
  for (const q of ["Can we pay Gazprombank tomorrow?", "Gazprombank payment desk"]) {
    const r = await screenSanctions("", q);
    assert.deepEqual([r.verdict, r.error], ["unknown", "needs_review"], q);
    assert.match(r.reason, /^Not cleared: "Gazprombank" in /, q);
  }
  for (const q of ["Gazprombank Moscow Branch", "Gazprombank's Moscow Branch", "Gazprombank. Moscow"]) {
    assert.deepEqual([(await screenSanctions("", q)).verdict, (await screenSanctions("", q)).error], ["unknown", "needs_review"], q);
  }
  assert.equal((await screenSanctions("", "Rust Foundation")).verdict, "no_match", "a short ordinary word is not enough");
  assert.notEqual((await screenSanctions("Are Python developers in Iran affected by sanctions?")).verdict, "possible_match", "a ship's name with no ship in the question");
});

test("a short name in common use is screened as the party's full name, and only while that is listed", async () => {
  for (const q of ["SMIC", "Is SMIC sanctioned?"]) {
    const r = await screenSanctions(q.endsWith("?") ? q : "", q.endsWith("?") ? "" : q);
    assert.deepEqual([r.verdict, r.closest?.id], ["possible_match", "30951"], q);
    assert.match(r.reason, /short name commonly used for Semiconductor Manufacturing International Corporation, which is listed/);
  }
  assert.equal((await screenSanctions("", "El Chapo")).verdict, "no_match", "not in this fixture's lists, so not flagged");
});

test("a programming language that is also a listed name is not flagged in a request that is not about sanctions", async () => {
  for (const q of ["Write a function to find the area of a rectangle. Python. It must pass the tests.", "Will Rust 1.102.0 be released by March?"]) {
    const r = await screenSanctions(q);
    assert.notEqual(r.verdict, "possible_match", q);
    assert.notEqual(r.verdict, "match", q);
  }
});

test("a question wholly about one party screens it, and says the future is not known", async () => {
  for (const [q, name] of [["Will ASML face new sanctions?", "ASML"], ["Has Nvidia been sanctioned?", "Nvidia"], ["Is Tether going to be sanctioned?", "Tether"]] as const) {
    const r = await screenSanctions(q);
    assert.equal(r.subject, name, q);
    assert.equal(r.verdict, "no_match", q);
  }
  const out = await served("Will ASML face new sanctions?");
  assert.match(String(out.answer), /^No match: "ASML".*not known/);
  assert.equal(out.matched, false);
  assert.ok(!asksFuture("Is ASML sanctioned?") && !asksFuture("Will I be fined under sanctions law?"));
});

test("a sentence with anything else in it is not read as such a question", () => {
  for (const q of ["Is it safe to send money to Ivan the plumber in Leeds?", "Will Russia face new sanctions?", "Is Ivan the plumber sanctioned?",
    "Is my supplier sanctioned?", "Are Toyota and Honda sanctioned?", "Will ASML sell to a sanctioned buyer?", "Is Gazprombank open on Sunday?"]) {
    assert.equal(askedName(q), null, q);
  }
  assert.equal(askedName("Is Bank of China on the OFAC SDN list?"), "Bank of China");
});

test("a listed domain name answers to its name, for review", async () => {
  for (const q of ["SUEX", "Is Suex sanctioned?"]) {
    const r = await screenSanctions(q.includes("?") ? q : "", q.includes("?") ? "" : q);
    assert.equal(r.verdict, "possible_match", q);
    assert.equal(r.closest!.id, "33151", q);
  }
});

test("a question about one list answers for that list first", async () => {
  const eu = await served("Does Vladimir Putin appear on the EU sanctions list?");
  assert.match(String(eu.answer), /^Listed: "Vladimir Putin" has the entry .* EU financial sanctions list\./);
  assert.equal(eu.on_requested_lists, true);
  // Huawei is on the non-SDN list: the entry is given, and nothing is said of the SDN list having none.
  const out = await served("Is Huawei on the OFAC SDN list?");
  assert.match(String(out.answer), /"HUAWEI TECHNOLOGIES CO\., LTD\." on the OFAC Consolidated \(non-SDN\) list/);
  assert.doesNotMatch(String(out.answer), /No entry|not (?:on|found)|listed elsewhere/i);
  assert.equal(out.matched, true);
  assert.equal(out.on_requested_lists, undefined);
});

test("with several parties named, the listed sentence says whose it is and no one flag answers for all", async () => {
  const out = await served("Are Gazprombank and Siemens on the OFAC SDN list?");
  assert.match(String(out.answer), /^Listed: "Gazprombank" has the entry .*"Siemens" was also screened/);
  assert.equal(out.on_requested_lists, undefined);
});
