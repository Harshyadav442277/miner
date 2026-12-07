import { test } from "node:test";
import assert from "node:assert/strict";
import { screenSanctions } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import type { ListedParty } from "../src/sanctions-lists";
import { fiveReads } from "./sanctions-fixtures";

// Review finding 5 (2026-12-06): a wallet written with fullwidth (compatibility) letters and digits was not recognised and stayed in the
// name as a junk word: a listed address read as a name and was cleared, and a listed name beside it was not found.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "individual", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const LISTED = "12aNKp2iDKuhEde2YfPdd4DFGenRUTKupL";
const CLEAN = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
const wide = (s: string): string => [...s].map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join("");

const reads = fiveReads();
reads[0]!.parties.push(party("16692", "SECHIN, Igor Ivanovich"), party("1", "WALLET HOLDER", { wallets: [`XBT ${LISTED}`] }));
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
const original = globalThis.fetch;
globalThis.fetch = (async (url: string) => String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
test.after(() => { globalThis.fetch = original; });

test("a listed wallet written in fullwidth letters and digits is that wallet", async () => {
  const r = await screenSanctions("", wide(LISTED));
  assert.equal(r.verdict, "match");
  assert.equal(r.subject_type, "wallet");
  assert.equal((await screenSanctions(`Is wallet ${wide(LISTED)} sanctioned?`)).verdict, "match");
});

test("a listed name beside any long digit-bearing token is screened without it, whatever the token is made of", async () => {
  // A combining mark inside the address: not a wallet in any reading, and still not a word of the name.
  const mark = `${CLEAN.slice(0, 12)}́${CLEAN.slice(12)}`;
  for (const w of [mark, `${wide(CLEAN)}x`, "0000000000000000000000000000000000000000"]) {
    const r = await screenSanctions("", `Igor Sechin ${w}`);
    assert.equal(r.verdict, "match", w);
    assert.equal(r.closest!.id, "16692");
  }
  // A listed wallet beside an innocent name is still the wallet match.
  const wallet = await screenSanctions("", `Maria Lopez ${LISTED}`);
  assert.equal(wallet.verdict, "match");
  assert.equal(wallet.subject_type, "wallet");
});

test("a listed name beside a fullwidth wallet is screened without the wallet as a junk word", async () => {
  for (const w of [wide(CLEAN), wide(CLEAN).slice(0, 10) + "ㅤ" + wide(CLEAN).slice(10)]) {
    const r = await screenSanctions("", `Igor Sechin ${w}`);
    assert.equal(r.verdict, "match");
    assert.equal(r.closest!.id, "16692");
  }
});
