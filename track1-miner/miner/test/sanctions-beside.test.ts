import { test } from "node:test";
import assert from "node:assert/strict";
import { screenSanctions } from "../src/sanctions";
import { sanctionsIntentFields } from "../src/intent-fields";
import { sanctionsSentence } from "../src/sanctions-answer";
import { encodeIndex } from "../src/sanctions-index";
import type { ListedParty, ListName } from "../src/sanctions-lists";
import { fiveReads } from "./sanctions-fixtures";

const EU: ListName = "EU Financial Sanctions Consolidated List";
const party = (list: ListName, id: string, name: string, aliases: string[] = [], type: ListedParty["type"] = "entity"): ListedParty =>
  ({ list, id, name, aliases, type, programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null });
const reads = fiveReads();
const add = (p: ListedParty): void => { reads.find((r) => r.list === p.list)!.parties.push(p); };
add(party("OFAC SDN", "1", "JSC MARINE WORKS VELDORSK", ["VELDORSK CORPORATION"]));
add(party(EU, "e1", "Joint Stock Company Marine Works Veldorsk"));
add(party("UK Sanctions List", "u1", "VELDORSKAYA MARINE WORKS"));
// Shares no full name with the match, and its other words are common ones.
add(party("OFAC SDN", "2", "ORBITEK"));
add(party(EU, "e2", "ORBITEK FILLER GROUP"));
// A name whose other word identifies it.
add(party("OFAC SDN", "3", "PLATINA"));
add(party(EU, "e3", "PLATINA KNIGHTSBRIDGE"));
// Two people can share a full name.
add(party("OFAC SDN", "4", "ZELNIK, Oskar Maria", ["ZELNIK, Oskar"], "individual"));
add(party(EU, "e4", "Oskar Maria Zelnik", [], "individual"));
// A descriptor pair is no identity.
add(party("OFAC SDN", "5", "BRAVOTEK", ["TRADING GROUP"]));
add(party(EU, "e5", "TRADING GROUP"));
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
globalThis.fetch = (async (url: string) =>
  String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
const screen = async (name: string) => sanctionsIntentFields(await screenSanctions("", name));

test("a list that prints only the long name of the matched party is named", async () => {
  const r = await screen("Veldorsk");
  assert.deepEqual([r.verdict, r.lists], ["match", ["OFAC SDN", EU]]);
  assert.match(sanctionsSentence(r as unknown as Record<string, unknown>)!, /on the US Treasury OFAC SDN list.*, and the EU financial sanctions list\./);
});

test("a longer name that is not the matched party's own is for review and names no list", async () => {
  const r = await screen("Orbitek");
  assert.deepEqual([r.verdict, r.lists], ["match", ["OFAC SDN"]]);
  assert.match(sanctionsSentence(r as unknown as Record<string, unknown>)!, /To review: "ORBITEK FILLER GROUP" on the EU financial sanctions list\./);
});

test("another party's name, a namesake and a shared descriptor add nothing", async () => {
  for (const name of ["Platina", "Bravotek"]) assert.deepEqual((await screen(name)).matches.map((m) => m.list), ["OFAC SDN"], name);
  assert.ok((await screen("Oskar Zelnik")).matches.every((m) => !m.shared_name && !m.inside_longer_name));
  // Nothing is added to a name no list carries.
  assert.equal((await screen("Knightsbridge")).verdict, "no_match");
});
