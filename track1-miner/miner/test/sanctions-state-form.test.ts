import { test } from "node:test";
import assert from "node:assert/strict";
import type { ListedParty, ListName, SanctionsLists } from "../src/sanctions-lists";
import { sanctionsIntentFields } from "../src/intent-fields";
import { screenParties, screenSanctions, type SanctionsResult, type Subject } from "../src/sanctions";
import { sanctionsSentence } from "../src/sanctions-answer";
import { withoutStateForm } from "../src/sanctions-words";

// "Rostec" was reported from the UK list alone: OFAC prints the name as STATE CORPORATION ROSTEC (production, 2026-12-28).

const party = (list: ListName, id: string, name: string, aliases: string[] = []): ListedParty => ({ list, id, name, aliases, type: "entity", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null });
const lists: SanctionsLists = { editions: [], unavailable: [], not_screened: [], parties: [
  party("OFAC SDN", "17260", "STATE CORPORATION ROSTEC", ["STATE CORPORATION FOR THE PROMOTION OF THE DEVELOPMENT, MANUFACTURE, AND EXPORT OF HIGH TECH PRODUCTS ROSTEC"]),
  party("UK Sanctions List", "RUS0238", "State Corporation for the Promotion of the Development, Manufacture and Export of High Technology Products \"Rostec\"", ["Rostec"]),
  party("UK Sanctions List", "RUS2724", "State Corporation Deposit Insurance Agency (DIA)"),
  party("EU Financial Sanctions Consolidated List", "EU1", "State Street Trading House Orlan"),
] };
const subject = (name: string): Subject => ({ name, dob_year: null, kind: null, wallet: null });
const hits = (name: string, at = 0.95): string[] => screenParties(subject(name), lists).filter((m) => m.score >= at).map((m) => m.id);

test("a state corporation is matched by its own name on every list that has it", () => {
  for (const name of ["Rostec", "State Corporation Rostec", "Russian State Corporation \"Rostec\""]) assert.deepEqual(hits(name).sort(), ["17260", "RUS0238"], name);
  assert.deepEqual(hits("Rostec State Corporation"), ["17260"]);
});

test("\"state\" and \"corporation\" are a legal form only together and in front of one distinctive word", () => {
  for (const name of ["State Street Corporation", "State Bank of India", "Empire State Corporation", "Interstate Corporation Rostec", "State Corporation", "State Corporation Services", "Deposit Insurance Agency", "State Corporation Deposit Insurance Agency"]) {
    assert.equal(withoutStateForm(name), null, name);
  }
  // Deposit insurance agencies exist in other countries too: that stays short of a match.
  for (const name of ["State Street Corporation", "State Bank of India", "Deposit Insurance Agency", "State Corporation", "Rostelecom"]) assert.deepEqual(hits(name), [], name);
});

test("a list that holds the name inside a longer one is named for review beside a match", () => {
  const m = (list: string, name: string, score: number) => ({ list, id: "1", name, matched_name: name, type: "entity", programs: [], score });
  const said = (matches: unknown[]): string => sanctionsSentence({ verdict: "match", subject: "Hezbollah", matches })!;
  assert.match(said([m("UK Sanctions List", "Hezbollah", 1), m("OFAC SDN", "LEBANESE HEZBOLLAH", 0.85)]), /on the UK list .*\. To review: "LEBANESE HEZBOLLAH" on the US Treasury OFAC SDN list\. A name match alone/);
  const fields = sanctionsIntentFields({ verdict: "match", subject: "Hezbollah", matches: [m("UK Sanctions List", "Hezbollah", 1), { ...m("OFAC SDN", "LEBANESE HEZBOLLAH", 0.85), inside_longer_name: true }], lists_checked: [] } as unknown as SanctionsResult);
  assert.deepEqual(fields.lists, ["UK Sanctions List"]);
  assert.doesNotMatch(said([m("UK Sanctions List", "Hezbollah", 1), m("UK Sanctions List", "Hezbollah Unit", 0.85)]), /To review/);
});

test("beside a match, no other list with a hit goes unnamed", () => {
  const m = (list: string, name: string, score: number, dob_check = "not_given") => ({ list, id: "1", name, matched_name: name, type: "individual", programs: [], score, dob_check, dob_years: [1960] });
  const r = { verdict: "match", subject: "Viktor Example", dob_year: 1970, lists_checked: [], matches: [m("OFAC SDN", "EXAMPLE, Viktor", 1, "agrees"), m("UK Sanctions List", "Viktar Exampel", 0.93),
    m("EU Financial Sanctions Consolidated List", "Viktor Example", 1, "differs")] };
  assert.deepEqual(sanctionsIntentFields(r as unknown as SanctionsResult).lists, ["OFAC SDN", "UK Sanctions List"], "a near spelling keeps its list; another birth year does not name one");
  assert.match(sanctionsSentence(r)!, /To review: "Viktar Exampel" on the UK list and "Viktor Example" on the EU financial sanctions list \(its birth year differs\)\./);
});

test("a match on one list keeps the second list that has only a near spelling", async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const row = (id: number, name: string): string => `${id},"${name}",-0- ,"SDGT",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `;
  const sdn = [row(1, "ORLANTEK"), ...Array.from({ length: 6 }, (_, i) => row(10 + i, `LEBANESE BANK ${i}`)), ...Array.from({ length: 1_100 }, (_, i) => row(100_000 + i, `FILLER ${i}`))].join("\r\n");
  const cons = [row(2, "LEBANESE ORLANTEK"), row(3, "ORLANTEC"), ...Array.from({ length: 150 }, (_, i) => row(200_000 + i, `NONSDN FILLER ${i}`))];
  const un = `<?xml version="1.0"?><CONSOLIDATED_LIST dateGenerated="2026-11-08T00:00:00Z"><INDIVIDUALS>${"<INDIVIDUAL><FIRST_NAME>FILLER</FIRST_NAME><SECOND_NAME>N</SECOND_NAME></INDIVIDUAL>".repeat(120)}</INDIVIDUALS><ENTITIES/></CONSOLIDATED_LIST>`;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    return new Response(u.endsWith("CONS_PRIM.CSV") ? cons.join("\r\n") : u.endsWith("CONS_ALT.CSV") ? "200000,1,\"aka\",\"NONSDN ALIAS\",-0- " : u.endsWith("SDN.CSV") ? sdn : u.endsWith("ALT.CSV") ? "100000,1,\"aka\",\"FILLER ALIAS\",-0- " : u.endsWith(".xml") ? un : "",
      { status: /CSV|\.xml/.test(u) ? 200 : 404 });
  }) as typeof globalThis.fetch;
  const near = sanctionsIntentFields(await screenSanctions("", "Orlantek"));
  assert.equal(near.verdict, "match");
  assert.deepEqual(near.lists, ["OFAC SDN", "OFAC Consolidated (non-SDN)"], JSON.stringify(near.matches));
  assert.ok(near.matches.every((x) => !x.inside_longer_name));
});
