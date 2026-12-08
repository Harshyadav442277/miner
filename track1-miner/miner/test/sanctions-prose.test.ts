import { test } from "node:test";
import assert from "node:assert/strict";
import type { ListedParty } from "../src/sanctions-lists";
import { screenSanctions } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import { fiveReads } from "./sanctions-fixtures";

// Production 2026-12-08 (docs/evidence/four-routes-2026-12-08): a question about a listed party was screened as one long "name" and
// cleared at 0.85. "Vladimir Putin currently", "our client Oleg Deripaska", "there any sanction", "Hamas and Hezbollah" and
// "s Sberbank on Treasury" all came back no_match.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "individual", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const entity = (id: string, name: string, aliases: string[] = []): ListedParty => party(id, name, { type: "entity", aliases });

const reads = fiveReads();
reads[0]!.parties.push(
  party("p1", "PUTIN, Vladimir"), entity("s1", "PJSC SBERBANK", ["SBERBANK"]), party("d1", "DERIPASKA, Oleg Vladimirovich"),
  entity("w1", "WAGNER GROUP"), entity("h1", "HAMAS"), entity("h2", "HIZBALLAH", ["HEZBOLLAH"]), party("m1", "MEDVEDEV, Dmitry"),
  party("k1", "KADYROV, Ramzan Akhmatovich"), party("u1", "USMANOV, Alisher"), party("se1", "SECHIN, Igor"), entity("g1", "GARANTEX"),
  entity("gn1", "PUBLIC JOINT STOCK COMPANY GAZPROM NEFT", ["GAZPROM NEFT"]), party("ma1", "MADURO MOROS, Nicolas"),
  party("am1", "ALI MOHAMMED"),
);
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
globalThis.fetch = (async (url: string) =>
  String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;

const listedInProse: Array<[string, RegExp]> = [
  ["Is Vladimir Putin currently sanctioned?", /PUTIN/],
  ["Is Russia's Sberbank on Treasury's sanctions list?", /SBERBANK/],
  ["Is our client Oleg Deripaska on a sanctions list?", /DERIPASKA/],
  ["Is there any sanction on the Wagner Group?", /WAGNER/],
  ["Are Hamas and Hezbollah on the SDN list?", /HAMAS|HIZBALLAH/],
  ["Do any sanctions apply to Alisher Usmanov?", /USMANOV/],
  ["Has the US sanctioned Garantex?", /GARANTEX/],
  ["We want to onboard Gazprom Neft as a supplier. Any sanctions concerns?", /GAZPROM/],
  ["Can I send money to Ramzan Kadyrov?", /KADYROV/],
  ["Is it true that Nicolas Maduro remains under US sanctions?", /MADURO/],
  ["Sanctions check for Igor Sechin please", /SECHIN/],
  ["Is it OK to ship goods to Dmitry Medvedev?", /MEDVEDEV/],
  ["Screen the customer named Mohammed Ali, born 1990 in London", /ALI MOHAMMED/],
];

for (const [question, listed] of listedInProse) {
  test(`a listed party inside a question is found, not cleared: ${question}`, async () => {
    for (const r of [await screenSanctions(question), await screenSanctions("", question)]) {
      assert.ok(r.verdict === "match" || r.verdict === "possible_match", `${r.verdict} for "${r.subject}": ${r.reason}`);
      assert.match(r.matches.map((m) => m.name).join(" "), listed);
    }
  });
}

test("an unlisted party is cleared under its own name, not under the words around it", async () => {
  for (const [question, name] of [["Is Tim Cook currently sanctioned?", "Tim Cook"], ["Is our client Satya Nadella on a sanctions list?", "Satya Nadella"],
    ["Is Tornado Cash still on the OFAC SDN list?", "Tornado Cash"], ["Is there any sanction on Microsoft?", "Microsoft"],
    ["Screen the customer named Satya Nadella against the OFAC list", "Satya Nadella"]] as const) {
    const r = await screenSanctions(question);
    assert.equal(r.verdict, "no_match", `${question} -> ${r.verdict} "${r.subject}"`);
    assert.equal(r.subject, name, question);
  }
});

test("a question that is cleared of nothing stays unknown when no name can be told apart", async () => {
  // The words around a name are read to find listed parties, never to clear one.
  for (const question of ["Can I send money to Satya Nadella?", "Are there sanctions against Cuba?", "Are there any new sanctions this week?"]) {
    const r = await screenSanctions(question);
    assert.equal(r.verdict, "unknown", `${question} -> ${r.verdict} "${r.subject}"`);
    assert.equal(r.error, "no_subject");
  }
});

test("an IMO number is not screened as a name, and is not cleared", async () => {
  for (const question of ["Is IMO 9189952 a sanctioned vessel?", "Screen vessel IMO 9189952", "IMO 9189952"]) {
    const r = question === "IMO 9189952" ? await screenSanctions("", question) : await screenSanctions(question);
    assert.equal(r.verdict, "unknown", `${question} -> ${r.verdict} "${r.subject}"`);
    assert.equal(r.error, "vessel_number_not_screened");
    assert.match(r.reason, /vessel's name/);
  }
});

test("a name alone is screened exactly as before, even when it reads like English", async () => {
  for (const name of ["Do Kwon", "SCREEN Holdings", "Will Smith", "Check Point Software", "Tim Cook"]) {
    const r = await screenSanctions("", name);
    assert.equal(r.verdict, "no_match", name);
    assert.equal(r.subject, name);
  }
});
