import { test } from "node:test";
import assert from "node:assert/strict";
import { screenSanctions } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import { parseUn, type ListedParty } from "../src/sanctions-lists";
import { parseUk } from "../src/sanctions-uk-eu";
import { fiveReads } from "./sanctions-fixtures";

// OFAC prints Latin names only; the UN (NAME_ORIGINAL_SCRIPT), the UK (NameNonLatinScript) and the EU (nameAlias) also carry
// Arabic, Persian, Chinese, Korean and Hebrew spellings (2026-12-06: UN 376, UK 3,970, EU about 1,300 outside Cyrillic and Greek).
// A name in such a script was `unknown` (unsupported_script); an exact original-script alias is now a match, and a name
// the screen cannot read is never a clearance.

test("the UN parser keeps the original-script name, and the UK parser keeps every non-Latin script, not only Cyrillic", () => {
  const un = parseUn(`<CONSOLIDATED_LIST><INDIVIDUALS><INDIVIDUAL><DATAID>1</DATAID><FIRST_NAME>SADDAM</FIRST_NAME><SECOND_NAME>HUSSEIN</SECOND_NAME>
    <REFERENCE_NUMBER>IQi.001</REFERENCE_NUMBER><NAME_ORIGINAL_SCRIPT>صدام حسين التكريتي</NAME_ORIGINAL_SCRIPT></INDIVIDUAL></INDIVIDUALS></CONSOLIDATED_LIST>`);
  assert.deepEqual(un[0]!.aliases, ["صدام حسين التكريتي"]);
  const uk = parseUk(`<Designations><Designation><UniqueID>AFG0003</UniqueID><Names><Name><Name6>HAQQANI NETWORK</Name6><NameType>Primary name</NameType></Name></Names>
    <NonLatinNames><NonLatinName><NameNonLatinScript>شبکه حقانی</NameNonLatinScript></NonLatinName><NonLatinName><NameNonLatinScript>王君正</NameNonLatinScript></NonLatinName></NonLatinNames>
    <IndividualEntityShip>Entity</IndividualEntityShip></Designation></Designations>`);
  assert.deepEqual(uk[0]!.aliases, ["شبکه حقانی", "王君正"]);
});

const party = (id: string, name: string, list: ListedParty["list"], aliases: string[], type: ListedParty["type"] = "entity"): ListedParty => ({
  list, id, name, aliases, type, programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null,
});
const reads = fiveReads();
reads[0]!.parties.push(party("12927", "MAHAN AIR", "OFAC SDN", []));
reads[4]!.parties.push(
  party("EU.12240.1", "Mahan Air", "EU Financial Sanctions Consolidated List", ["ماهان ایر"]),
  party("EU.4169.45", "Chol Sam Kim", "EU Financial Sanctions Consolidated List", ["金铁三"], "individual"),
  party("EU.9", "Abu Example Ali Tikriti", "EU Financial Sanctions Consolidated List", ["أبو مثال علي التكريتي"], "individual"),
);
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
const original = globalThis.fetch;
globalThis.fetch = (async (url: string) => String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
test.after(() => { globalThis.fetch = original; });

test("an exact original-script alias is a match, with its list and record", async () => {
  const persian = await screenSanctions("", "ماهان ایر");
  assert.equal(persian.verdict, "match");
  assert.equal(persian.closest!.id, "EU.12240.1");
  assert.equal(persian.closest!.matched_name, "ماهان ایر");
  assert.equal((await screenSanctions("", "金铁三")).verdict, "match");
  assert.equal((await screenSanctions("Is 金铁三 sanctioned?")).verdict, "match");
});

test("Arabic marks, tatweel and look-alike letters of the Arabic and Persian alphabets do not change the name", async () => {
  assert.equal((await screenSanctions("", "مَاهَان ایـر")).verdict, "match", "vowel marks and tatweel");
  assert.equal((await screenSanctions("", "ماهان اير")).verdict, "match", "Arabic yeh for Persian yeh");
  assert.equal((await screenSanctions("", "ماهان  ایر")).verdict, "match", "extra space");
});

test("a part of a listed Arabic name is a possible match, never a clearance", async () => {
  const r = await screenSanctions("", "أبو مثال علي");
  assert.equal(r.verdict, "possible_match");
});

test("a name in a script that matches no alias is unknown, never no_match", async () => {
  for (const n of ["马云", "محمد بن سلمان", "דוד כהן", "봉준호"]) {
    const r = await screenSanctions("", n);
    assert.equal(r.verdict, "unknown", n);
    assert.equal(r.error, "unsupported_script");
    assert.match(r.reason, /not a clearance/);
  }
});

test("a name written partly in an unreadable script is not cleared on its readable part", async () => {
  const hit = await screenSanctions("", "Mahan Air ماهان ایر");
  assert.equal(hit.verdict, "match");
  const mixed = await screenSanctions("", "John Smith 马云");
  assert.equal(mixed.verdict, "unknown");
  assert.equal(mixed.error, "partly_unreadable_script");
  const listedLatin = await screenSanctions("", "Mahan Air 马云");
  assert.equal(listedLatin.verdict, "match", "a hit on the readable part stays a hit");
});
