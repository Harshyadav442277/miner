import { test } from "node:test";
import assert from "node:assert/strict";
import type { ListedParty } from "../src/sanctions-lists";
import { screenSanctions } from "../src/sanctions";
import { describedName } from "../src/sanctions-prose";
import { encodeIndex } from "../src/sanctions-index";
import { fiveReads } from "./sanctions-fixtures";

// Names, aliases and birth years as the published lists of 2026-12-17 to 2026-12-25 carry them, keyed by OFAC entry number.
const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "entity", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const person = (id: string, name: string, year: number, aliases: string[] = []): ListedParty => party(id, name, { type: "individual", dob_years: [year], aliases });
const reads = fiveReads();
reads[0]!.parties.push(
  person("8279", "BOUT, Viktor Anatolijevitch", 1967), person("20157", "KIM, Jong Un", 1984), person("50001", "KIM, Jung Jong", 1962),
  person("12735", "AL-ASSAD, Bashar", 1965, ["AL ASSAD, Bashar Hafez"]), person("16692", "SECHIN, Igor", 1960), person("26945", "KHAMENEI, Ali Husseini", 1939),
  person("35096", "PUTIN, Vladimir", 1952), party("17022", "ROSNEFT", { aliases: ["ROSNEFT OIL COMPANY"] }), party("16984", "PJSC SBERBANK"),
  party("36025", "GARANTEX", { aliases: ["GARANTEX EUROPE OU"] }), party("17016", "GAZPROMBANK JOINT STOCK COMPANY"), party("24000", "KRAKERN LIMITED"));
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
globalThis.fetch = (async (url: string) =>
  String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;

test("a listed name with a note, a description or request wording beside it is matched, never cleared", async () => {
  const asks: Array<[string, string]> = [["Bashar al-Assad (Syria)", "12735"], ["Bashar al-Assad, former president of Syria", "12735"], ["Kim Jong Un, DPRK leader", "20157"],
    ["Is Kim Jong Un sanctioned?", "20157"], ["Is Kim Jong Un on the UN list?", "20157"], ["Screen Rosneft against the UK list", "17022"], ["Check Sberbank against OFAC", "16984"],
    ["Rosneft (Russia)", "17022"], ["Garantex (crypto exchange)", "36025"], ["Gazprombank, a Russian state bank", "17016"], ["Igor Sechin (Rosneft)", "16692"], ["ali khamenei (iran)", "26945"]];
  for (const [name, id] of asks) {
    const r = await screenSanctions("", name);
    assert.equal(r.verdict, "match", name);
    assert.equal(r.closest!.id, id, name);
  }
});

test("a note that holds the listed party is still compared", async () => {
  const r = await screenSanctions("", "Acme Trading (Igor Sechin)");
  assert.equal(r.verdict, "possible_match");
  assert.equal(r.closest!.id, "16692");
});

test("a birth date in the name parameter is read, and a differing one is for review", async () => {
  const same = await screenSanctions("", "Viktor Bout (born 13 January 1967)");
  assert.equal(same.verdict, "match");
  assert.equal(same.closest!.dob_check, "agrees");
  const other = await screenSanctions("", "Viktor Bout, DOB 1990");
  assert.equal(other.verdict, "possible_match");
  assert.equal(other.closest!.dob_check, "differs");
  assert.equal(other.dob_year, 1990);
});

test("unlisted names with a note stay clear", async () => {
  for (const n of ["Kraken (Payward, Inc.)", "Toyota Motor Corporation (Japan)", "Tim Cook, chief executive of Apple", "Screen Microsoft against the EU list"]) {
    assert.equal((await screenSanctions("", n)).verdict, "no_match", n);
  }
});

test("what is set aside from a name", () => {
  const cases: Array<[string, string | null]> = [["Bashar al-Assad (Syria)", "Bashar al-Assad"], ["Viktor Bout, DOB 1990", "Viktor Bout"], ["Screen Rosneft against the UK list", "Rosneft"],
    ["Ivanov, Sergey", null], ["SCREEN Holdings", null], ["Check Point Software Technologies", null], ["Bank for International Settlements", null], ["Marks and Spencer", null], ["(Syria)", null], ['{"name":"X (Y)"}', null]];
  for (const [text, name] of cases) assert.equal(describedName(text), name, text);
});

test("the verb of a sanctions question is not part of the name", async () => {
  assert.equal((await screenSanctions("", "Will ASML face new sanctions?")).subject, "ASML");
});
