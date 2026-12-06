import { test } from "node:test";
import assert from "node:assert/strict";
import type { ListedParty, SanctionsLists } from "../src/sanctions-lists";
import { nameTokens } from "../src/sanctions-names";
import { screenParties, screenSanctions, stripTitles } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import { fiveReads } from "./sanctions-fixtures";

// Held-out run 2026-12-06 (docs/evidence/sanctions-heldout-2026-12-06): "President Nicolas Maduro", "Ayatollah Ali Khamenei" and
// "General Min Aung Hlaing" were cleared (no_match); a zero-width space inside a first name cleared a listed name.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "individual", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const L = (parties: ListedParty[]): SanctionsLists => ({ parties, editions: [], unavailable: [], not_screened: [], wallets_complete: true });
const subject = (name: string, dob: number | null = null) => ({ name, dob_year: dob, kind: null, wallet: null });

test("a zero-width or other invisible format character inside a word is not a word break", () => {
  assert.deepEqual(nameTokens("Vik​tor Vekselberg"), ["viktor", "vekselberg"]);
  assert.deepEqual(nameTokens("Igor­Sechin﻿"), ["igorsechin"]);
});

test("a leading title is removed only when two words remain", () => {
  assert.deepEqual(stripTitles(["president", "nicolas", "maduro"]), ["nicolas", "maduro"]);
  assert.deepEqual(stripTitles(["prime", "minister", "min", "aung"]), ["min", "aung"]);
  assert.deepEqual(stripTitles(["ayatollah", "ali", "khamenei"]), ["ali", "khamenei"]);
  assert.equal(stripTitles(["general", "electric"]), null, "General Electric is a company");
  assert.equal(stripTitles(["sultan", "ahmed"]), null);
  assert.equal(stripTitles(["igor", "sechin"]), null);
});

test("a title before a listed name does not clear it, and the title-less name is not required to exist", () => {
  const lists = L([party("1", "MADURO MOROS, Nicolas"), party("2", "KHAMENEI, Ali Husseini"), party("3", "GENERAL ELECTRIC TRADING", { type: "entity" })]);
  for (const [q, id] of [["President Nicolas Maduro", "1"], ["Ayatollah Ali Khamenei", "2"], ["Mr. President Nicolas Maduro Moros", "1"]] as const) {
    const m = screenParties(subject(q), lists);
    assert.equal(m[0]?.id, id, q);
    assert.ok(m[0]!.score >= 0.9, `${q} ${m[0]?.score}`);
  }
  // A real name that starts with a title word is still compared whole.
  assert.equal(screenParties(subject("General Electric Trading"), lists)[0]!.id, "3");
});

test("several different listed people matching a name equally, with no birth year, are a possible match, not a match", async (t) => {
  const reads = fiveReads();
  const four = ["IVANOV, Sergey Borisovich", "IVANOV, Sergey Sergeevich", "IVANOV, Sergey Petrovich", "IVANOV, Sergey Ilyich"]
    .map((n, i) => party(String(i + 1), n, { dob_years: [1953 + i * 10] }));
  reads[0]!.parties.push(...four, party("9", "ZHANG, Wei", { dob_years: [1977] }),
    party("25578", "BANK MELLI IRAN", { type: "entity", aliases: ["MELLI BANK"] }), party("25579", "MELLI BANK BRANCH", { type: "entity", aliases: ["BANK MELLI IRAN"] }),
    party("24283", "DERIPASKA, Oleg Vladimirovich"), party("24284", "DERIPASKA, Marina"), party("e1", "DERIPASKA TRADING LLC", { type: "entity" }),
    ...Array.from({ length: 6 }, (_, i) => party(`c${i}`, `IVANOV, Pavel ${["Aa", "Bb", "Cc", "Dd", "Ee", "Ff"][i]}`)));
  const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const common = await screenSanctions("", "Sergey Ivanov");
  assert.equal(common.verdict, "possible_match");
  assert.match(common.reason, /4 different listed parties/);
  const dated = await screenSanctions("Screen 'Sergey Ivanov', born 1953");
  assert.equal(dated.verdict, "match", "a birth year that agrees with one of them settles it");
  // One listing: nothing in the lists separates a rare name from a common one, so a single exact listing stays a match.
  assert.equal((await screenSanctions("", "Wei Zhang")).verdict, "match");
  // Two listed organisations answering to one name are one organisation's branches, not two people.
  assert.equal((await screenSanctions("", "Bank Melli Iran")).verdict, "match");
});

// The lists of the test above stay cached for this process, so the single-word cases use them.
test("a single word that is the rare name word of listed people is a possible match, not a clearance", async () => {
  const rare = await screenSanctions("", "Deripaska");
  assert.equal(rare.verdict, "possible_match");
  assert.match(rare.reason, /single word/);
  assert.ok(rare.matches.length >= 2);
  // A word that is in no listed name is still a clearance.
  assert.equal((await screenSanctions("", "Pneumonia")).verdict, "no_match");
  // Known limitation: a name word of more than four listed people of one list is left to the old answer.
  assert.equal((await screenSanctions("", "Ivanov")).verdict, "no_match");
});
