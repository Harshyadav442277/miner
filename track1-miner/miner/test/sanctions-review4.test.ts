import { test } from "node:test";
import assert from "node:assert/strict";
import { screenSanctions } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import type { ListedParty } from "../src/sanctions-lists";
import { fiveReads } from "./sanctions-fixtures";

// Review finding 10 (2026-12-06): a word of 20 or more letters and digits with a digit in it was deleted from the name as "address-sized",
// also when it was a name written with digits for letters and joined by hyphens. No word is deleted now: the name as typed is screened as
// well, and the stricter result counts.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "individual", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const reads = fiveReads();
reads[0]!.parties.push(party("16692", "SECHIN, Igor Konstantinovich Vladimirovich"));
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
const original = globalThis.fetch;
globalThis.fetch = (async (url: string) => String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
test.after(() => { globalThis.fetch = original; });

test("a listed name that is one long hyphen-joined word with digits for letters still matches", async () => {
  for (const name of ["S3chin-Ig0r-Konstantinovich-Vladimirovich", "S3chin_Ig0r_Konstantinovich_Vladimirovich"]) {
    const r = await screenSanctions("", name);
    assert.equal(r.verdict, "match", name);
    assert.equal(r.closest!.id, "16692");
  }
  // Beside an unlisted wallet the same holds, and the address-sized word is still not a name word.
  const withWallet = await screenSanctions("", "S3chin-Ig0r-Konstantinovich-Vladimirovich 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa");
  assert.equal(withWallet.verdict, "match");
  const plain = await screenSanctions("", "Igor Sechin Konstantinovich Vladimirovich 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa");
  assert.equal(plain.verdict, "match");
});
