import { test } from "node:test";
import assert from "node:assert/strict";
import { screenParties, screenSanctions } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import type { ListedParty, SanctionsLists } from "../src/sanctions-lists";
import { fiveReads } from "./sanctions-fixtures";

// Review finding 4 (2026-12-06): only the Unicode format class (Cf) was stripped from a name. The Hangul fillers U+115F, U+1160,
// U+3164 and U+FFA0 (default-ignorable letters) and the braille blank U+2800 survived, split a word in two or added a word,
// and a listed name scored below the match threshold or was read as a clearance.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "individual", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const listed = [party("24306", "VEKSELBERG, Viktor Feliksovich"), party("16692", "SECHIN, Igor Ivanovich"), party("12927", "MAHAN AIR", { type: "entity" })];
const L = (): SanctionsLists => ({ parties: listed, editions: [], unavailable: [], not_screened: [], wallets_complete: true });
const subject = (name: string) => ({ name, dob_year: null, kind: null, wallet: null });

const BLANKS: Array<[string, string]> = [["hangul filler U+3164", "ㅤ"], ["halfwidth hangul filler U+FFA0", "ﾠ"], ["hangul choseong filler U+115F", "ᅟ"],
  ["hangul jungseong filler U+1160", "ᅠ"], ["braille blank U+2800", "⠀"], ["zero width space", "​"], ["zero width joiner", "‍"],
  ["word joiner", "⁠"], ["combining grapheme joiner", "͏"], ["variation selector", "️"], ["tag character", "\u{e0041}"], ["left-to-right mark", "‎"],
  ["emoji", "\u{1F600}"], ["trade mark sign", "™"]];

test("an invisible or blank-looking character inside a word, between words or around a name never lowers a listed name's score", () => {
  for (const [label, c] of BLANKS) {
    for (const name of [`Vik${c}tor Vekselberg`, `Viktor${c}Vekselberg`, `Viktor ${c} Vekselberg`, `${c}Igor Sechin${c}`, `Igor Sec${c}hin`, `Mahan${c}Air`]) {
      const clean = name.split(c).join("");
      const cleanScore = screenParties(subject(name.includes("Mahan") ? "Mahan Air" : clean.replace(/Viktor ?Vekselberg/, "Viktor Vekselberg").replace(/IgorSechin/, "Igor Sechin")), L())[0]?.score ?? 0;
      const got = screenParties(subject(name), L())[0]?.score ?? 0;
      assert.ok(got >= 0.95 && got >= cleanScore - 0.001, `${label}: ${JSON.stringify(name)} scored ${got} (clean ${cleanScore})`);
    }
  }
});

test("through the route: such a name is a match, and never a clearance", async (t) => {
  const reads = fiveReads();
  reads[0]!.parties.push(...listed, party("1", "WALLET HOLDER", { wallets: ["XBT 12aNKp2iDKuhEde2YfPdd4DFGenRUTKupL"] }));
  const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  for (const [label, c] of BLANKS) {
    const r = await screenSanctions("", `Vik${c}tor Veksel${c}berg`);
    assert.equal(r.verdict, "match", `${label}: ${r.verdict} ${r.error ?? ""}`);
    const wallet = await screenSanctions("", `1A1zP1eP5QGefi2DMPTf${c}TL5SLmv7DivfNa`);
    assert.notEqual(wallet.verdict, "match", "an address with a character inserted is not that address");
  }
  // A listed wallet with a blank character pasted into it is that wallet: it is never read as a name and cleared.
  for (const [label, c] of BLANKS) {
    const r = await screenSanctions("", `12aNKp2iDKuhEde2Yf${c}Pdd4DFGenRUTKupL`);
    assert.equal(r.verdict, "match", label);
    assert.equal(r.subject_type, "wallet");
  }
});
