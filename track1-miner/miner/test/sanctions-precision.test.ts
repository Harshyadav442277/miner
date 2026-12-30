import { test } from "node:test";
import assert from "node:assert/strict";
import type { ListedParty, SanctionsLists } from "../src/sanctions-lists";
import { screenParties, screenSanctions } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import { isWholeName } from "../src/sanctions-prose";
import { cutShort, soundsAlike, spelledAlike, withoutShipPrefix } from "../src/sanctions-words";
import { fiveReads } from "./sanctions-fixtures";

// Read against the lists of 2026-12-25: each first name was a possible match (matched: true) for the listing beside it.
let n = 0;
const party = (name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id: `x${++n}`, name, aliases: [], type: "entity", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const person = { type: "individual" as const };
const best = (subject: string, listed: ListedParty): number => {
  const lists = { parties: [listed], editions: [], unavailable: [], not_screened: [], wallets_complete: true } as unknown as SanctionsLists;
  return screenParties({ name: subject, dob_year: null, kind: null, wallet: null }, lists)[0]?.score ?? 0;
};

test("a word that only starts alike does not make two names one", () => {
  for (const [asked, listed, o] of [["Carlos Rodriguez", "CARO RODRIGUEZ, Gilberto", person], ["PayPal Holdings", "PAPA HOLDING LTD", {}], ["Alibaba Group", "ALIADA GROUP, INC.", {}],
    ["Li Wei", "WEI, Lin Na", person], ["Vladimir Popov", "POSPELOV, Vladimir Yakovlevich", person], ["Orion Shipping & Trading", "HORIZON HARVEST SHIPPING LLC", {}],
    ["Elena Petrova", "TIMCHENKO, Elena Petrovna", person], ["Ivan Petrov", "Ivan Petrovich PAVLICHENKO", person], ["Long Xing 627", "LONG XING 626", { type: "vessel" }]] as const) {
    assert.ok(best(asked, party(listed, o)) < 0.9, `${asked} / ${listed}`);
  }
});

test("slips, other romanisations, shortened words and added descriptors are still found", () => {
  for (const [asked, listed, o] of [["Viktor But", "BOUT, Viktor Anatolijevitch", person], ["Ivan Petrof", "PETROV, Ivan", person], ["Wajeeh Mahmud", "MAHMUD, Wajih", person],
    ["Rushaan Trading", "ROSHAN TRADING COMPANY", {}], ["Kiber Service", "KIBER SERVIS, OOO", {}], ["Caspian Air", "CASPIAN AIRLINES", {}], ["Daewon Industries", "DAEWON INDUSTRY COMPANY", {}],
    ["Mohammed Hassan", "HASSAN, Muhammad", person], ["Grinex Exchange", "GRINEX LLC", {}], ["Ali Derakhshan", "DERAKHSHAN, Alireza", person], ["Aymen Jomaa", "JOUMHA, Aymen", person]] as const) {
    assert.ok(best(asked, party(listed, o)) >= 0.9, `${asked} / ${listed}: ${best(asked, party(listed, o))}`);
  }
});

test("a ship prefix does not clear a listed vessel (production, 2026-12-26)", () => {
  const ship = party("LONG XING 627", { type: "vessel" });
  for (const asked of ["M/T Long Xing 627", "MT Long Xing 627", "M.T. Long Xing 627", "vessel MV Long Xing 627", "Long Xing 627"]) assert.equal(best(asked, ship), 1, asked);
  assert.equal(withoutShipPrefix("Mtkvari Trading"), null);
  assert.equal(withoutShipPrefix("MS"), null);
});

test("the end of an ordinary company's name does not leave it uncleared; words of a request before a name still do", async () => {
  const reads = fiveReads();
  reads[0]!.parties.push(party("PACIFIC OCEAN SHIPPING LIMITED"), party("DW CAPITAL HOLDINGS PTE. LTD."), party("ROYAL SHIPPING AGENCY"), party("SECHIN, Igor", person),
    party("Amigo Amigo", { type: "individual", aliases: ["Marine"] }), party("MARINEX LIMITED"),
    party("ZUBAIDI, Karim", { type: "individual", aliases: ["Kovtunenko"] }), party("AL-SHARAFI, Sami", { type: "individual", aliases: ["Abu-Zahra"] }));
  const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
  globalThis.fetch = (async (url: string) => (String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 }))) as typeof globalThis.fetch;
  for (const name of ["Blue Ocean Shipping LLC", "Northstar Capital Holdings Ltd", "Opal Lantern Demo Marine Inc"])assert.equal((await screenSanctions("", name)).verdict, "no_match", name);
  for (const name of ["Payment To Royal Shipping Agency", "Kindly verify Igor Sechin", "Director Igor Sechin", "PAYMENT TO PACIFIC SECHIN IGOR"]) assert.notEqual((await screenSanctions("", name)).verdict, "no_match", name);
  // A listed person or a distinctive alias before a legal form stays flagged (security review of e0ba1fcd, 2026-12-30).
  for (const name of ["Acme Global Igor Sechin LLC", "Acme Global Sechin Igor Ltd", "Acme Global Trade Kovtunenko LLC", "Acme Global Trade Abu-Zahra LLC"]) {
    assert.equal((await screenSanctions("", name)).verdict, "possible_match", name);
  }
});

test("word rules", () => {
  assert.ok(soundsAlike("noor", "nour") && soundsAlike("servis", "service") && !soundsAlike("rahim", "rahman"));
  assert.ok(spelledAlike("bout", "but") && !spelledAlike("li", "lin") && !spelledAlike("petrova", "petrovna"));
  assert.ok(cutShort("combat", "combatant") && !cutShort("petrov", "petrovich"));
  assert.ok(isWholeName("Blue Ocean Shipping LLC", "Shipping LLC") && !isWholeName("Payment To Royal Shipping", "Royal Shipping") && !isWholeName("BLUE OCEAN SHIPPING", "SHIPPING"));
});
