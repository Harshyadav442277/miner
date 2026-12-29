import { test } from "node:test";
import assert from "node:assert/strict";
import type { ListedParty } from "../src/sanctions-lists";
import { screenParties, screenSanctions } from "../src/sanctions";
import { listedNames } from "../src/sanctions-prose";
import { encodeIndex } from "../src/sanctions-index";
import { fiveReads } from "./sanctions-fixtures";

// Release review, 2026-12-25, against the live lists: each of these came back matched=false with Gazprombank or VTB never compared.
const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "entity", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const reads = fiveReads();
reads[0]!.parties.push(party("g1", "GAZPROMBANK JOINT STOCK COMPANY", { aliases: ["GAZPROMBANK"] }), party("v1", "VTB BANK PUBLIC JOINT STOCK COMPANY", { aliases: ["VTB"] }), party("sm", "LLC SMITH", { aliases: ["SMITH"] }), party("ha", "HALVORSEN LLC"), party("hp", "HALVORSEN, Nils", { type: "individual" }), party("or", "ORBITALIS JSC"),
  party("iv", "PETROV, Ivan", { type: "individual", aliases: ["IVAN"] }));
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
globalThis.fetch = (async (url: string) =>
  String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;

test("a listed party is never cleared for its place, case or length in a list of names", async () => {
  const asks: Array<[string, string]> = [["Are Toyota and Honda and gazprombank sanctioned?", ""], ["Are Toyota, Honda, Nestle, Siemens, Adidas and Gazprombank sanctioned?", ""],
    ["Is Toyota or gazprombank sanctioned?", ""], ["Are Toyota, VTB and Honda sanctioned?", ""], ["", "Toyota Motor Corporation and Gazprombank"], ["", "Toyota, Gazprombank"],
    ["", "Toyota or Honda or Nestle or Siemens or Adidas or Gazprombank"], ["", "Nestle; Siemens; VTB"]];
  for (const [q, n] of asks) {
    const r = await screenSanctions(q, n);
    assert.ok(r.verdict === "match" || r.verdict === "possible_match", `${q || n} -> ${r.verdict}`);
    assert.match(r.closest!.name, /GAZPROMBANK|VTB/);
  }
});

test("names joined by 'and' alone may be one firm, so the hit is for review", async () => {
  const r = await screenSanctions("", "Toyota and Gazprombank");
  assert.deepEqual([r.verdict, r.also_screened!.map((o) => [o.name, o.verdict])], ["possible_match", [["Toyota", "no_match"]]]);
  assert.equal((await screenSanctions("", "Smith and Weston")).verdict, "possible_match");
  assert.equal((await screenSanctions("Are Toyota and gazprombank sanctioned?")).verdict, "match");
});

test("a second listed party beside a match is reported with it", async () => {
  const r = await screenSanctions("Are Gazprombank, VTB and Toyota on the SDN list?");
  assert.equal(r.verdict, "match");
  assert.deepEqual(r.also_screened!.map((o) => [o.name, o.verdict]).sort(), [["Toyota", "no_match"], ["VTB", "match"]]);
});

test("unlisted names stay cleared, and a person's name with a birth date is not split into firms", async () => {
  for (const [q, n] of [["Are Toyota and Honda sanctioned?", ""], ["", "Marks and Spencer"], ["", "Ernst & Young"], ["", "Johnson, Ivan, DOB 1974"], ["", "Smith, John, DOB 1974"]] as const) {
    assert.equal((await screenSanctions(q, n)).verdict, "no_match", q || n);
  }
});

test("a list too long to screen whole is not cleared", async () => {
  const r = await screenSanctions("", Array.from({ length: 14 }, (_, i) => `Alpha${String.fromCharCode(97 + i)} Works`).join(", "));
  assert.equal(r.verdict, "unknown");
});

test("list parts lose the question's words at their ends only", () => {
  assert.deepEqual(listedNames("Are Toyota, VTB and Honda on the SDN list?"), ["Toyota", "VTB", "Honda"]);
  assert.deepEqual(listedNames("Acme Trading LLC, 12 Main Street, Germany"), ["Acme Trading LLC"]);
  assert.deepEqual(listedNames("Is Gazprombank sanctioned?"), []);
});

test("a listing whose birth year fits leads one whose year differs, whatever given name each bears", () => {
  const parties = [party("a", "PETROV, Ivan Ivanovich", { type: "individual", aliases: ["Ivan Petrov"], dob_years: [1950] }), party("b", "PETROV, I.", { type: "individual", aliases: ["Petrov Ivan"], dob_years: [1974] })];
  const lists = { parties, editions: [], unavailable: [], not_screened: [], wallets_complete: true } as unknown as Parameters<typeof screenParties>[1];
  const out = screenParties({ name: "Ivan Petrov", dob_year: 1974, kind: null, wallet: null }, lists);
  assert.equal(out[0]!.id, "b");
});

test("a legal form before the 'and', or a question about both, makes two parties, and each is reported", async () => {
  for (const [q, n] of [["", "Toyota Motor N.V. and Gazprombank"], ["Which of them is sanctioned?", "Gazprombank and Toyota Motor"], ["Check Toyota Motor N.V. and Gazprombank for sanctions", ""]] as const) {
    const r = await screenSanctions(q, n);
    assert.deepEqual([r.verdict, r.subject], ["match", "Gazprombank"], q || n);
    assert.deepEqual(r.also_screened!.map((o) => o.verdict), ["no_match"], q || n);
    assert.match(r.also_screened![0]!.name, /^Toyota Motor/);
  }
  const both = await screenSanctions("", "Toyota Motor N.V. and Gazprombank and VTB");
  assert.deepEqual(both.also_screened!.map((o) => [o.name, o.verdict, o.lists]), [["VTB", "match", ["OFAC SDN"]], ["Toyota Motor N.V.", "no_match", undefined]]);
  const clear = await screenSanctions("Is either of them listed?", "Toyota Motor and Honda");
  assert.deepEqual([clear.verdict, clear.subject, clear.also_screened!.map((o) => o.name)], ["no_match", "Toyota Motor", ["Honda"]]);
});

test("one name is not split into parties", async () => {
  for (const n of ["Marks and Spencer", "Ernst & Young", "Weston, John"]) assert.equal((await screenSanctions("", n)).also_screened, undefined, n);
  assert.equal((await screenSanctions("", "Petrov, Ivan")).also_screened, undefined);
  for (const q of ["Screen Toyota and Gazprombank: which of them is sanctioned?", "Is Gazprombank, founded in Vetland, sanctioned and why?"]) {
    assert.ok(((await screenSanctions(q)).also_screened ?? []).every((o) => o.name === "Toyota"), q);
  }
  assert.equal((await screenSanctions("Is Gazprombank and its subsidiaries sanctioned?")).also_screened, undefined);
});

test("two listed organisations joined by 'and' are two matches, and two surnames may be one firm", async () => {
  const r = await screenSanctions("", "Gazprombank and Orbitalis");
  assert.deepEqual([r.verdict, r.subject, r.also_screened!.map((o) => [o.name, o.verdict])], ["match", "Gazprombank", [["Orbitalis", "match"]]]);
  assert.equal((await screenSanctions("", "Smith and Halvorsen")).verdict, "possible_match");
});

test("a person written surname first is not reported a second time by the given names", async () => {
  const r = await screenSanctions("", "PUTIN, Vladimir Vladimirovich");
  assert.equal(r.verdict, "match");
  assert.equal(r.also_screened, undefined);
});
