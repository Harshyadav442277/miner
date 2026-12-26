import { test } from "node:test";
import assert from "node:assert/strict";
import { screenSanctions } from "../src/sanctions";
import { sanctionsAnswer } from "../src/sanctions-answer";
import { sanctionsIntentFields } from "../src/intent-fields";
import { encodeIndex } from "../src/sanctions-index";
import type { ListedParty } from "../src/sanctions-lists";
import { fiveReads } from "./sanctions-fixtures";

// Review of aa4201e6 and b4953b78 (2026-12-26): "no entry on the list you asked about" cleared listed parties in five ways,
// so nothing is said of a list but that the party found has an entry on it. A namesake there is not that party.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "individual", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const reads = fiveReads();
const [sdn, , un, uk] = reads;
sdn!.parties.push(...["Aaron", "Boris", "Claude", "Dimitri"].map((n, i) => party(`z${i}`, `ZORBALOV, ${n}`)),
  party("zv", "ZORVEXA OTC, S.R.O.", { type: "entity", aliases: ["zorvexa.io"] }),
  party("v1", "VASIC, Dragomir", { dob_years: [1960] }));
uk!.parties.push(...["Edgar", "Felix"].map((n, i) => party(`u${i}`, `${n} ZORBALOV`, { list: "UK Sanctions List" })),
  party("un1", "QUANTOR NORTH", { list: "UK Sanctions List", type: "entity", aliases: ["شركة النور"] }),
  party("v2", "Dragomir VASIC", { list: "UK Sanctions List", dob_years: [1985] }));
// Four on SDN and two on UN come first, so the UK entries are sixth and seventh, past the five a word hit keeps.
un!.parties.push(...["Gregor", "Henrik"].map((n, i) => party(`n${i}`, `ZORBALOV, ${n}`, { list: "UN Security Council Consolidated" })));
un!.parties.push(party("zu", "ZORVEXA TRADING", { list: "UN Security Council Consolidated", type: "entity" }));
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
const original = globalThis.fetch;
globalThis.fetch = (async (url: string) => String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
test.after(() => { globalThis.fetch = original; });

const served = async (question: string, name = "") =>
  sanctionsAnswer({ ...sanctionsIntentFields(await screenSanctions(question, name)), checked_at: "2026-12-26T00:00:00Z" });
const DENIAL = /No entry matching|not on the|listed elsewhere/i;

test("nothing is ever said of an asked list without an entry of the party found", async () => {
  for (const [question, name] of [["Is Zorbalov on the UK sanctions list?", ""], ["Is this on the OFAC SDN list?", "شركة النور"],
    ["Is Zorvexa on the UN sanctions list?", ""], ["Is Dragomir Vasic on the UN sanctions list?", ""]] as const) {
    const out = await served(question, name);
    assert.equal(out.matched, true, question);
    assert.doesNotMatch(String(out.answer), DENIAL, question);
    assert.notEqual(out.on_requested_lists, false, question);
  }
});

test("a domain hit does not hide a whole-word hit on another list", async () => {
  const ids = ((await served("Is Zorvexa sanctioned?")).matches as { id: string }[]).map((m) => m.id);
  assert.ok(ids.includes("zv") && ids.includes("zu"), ids.join());
});

test("a namesake on the asked list is not reported as the party found", async () => {
  const out = await served("Is Dragomir Vasic on the UK sanctions list?");
  assert.equal((out.matches as { id: string }[])[0]!.id, "v1");
  assert.doesNotMatch(String(out.answer), /^(?:Possibly l|L)isted:/);
});
