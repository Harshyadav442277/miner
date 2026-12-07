import { test } from "node:test";
import assert from "node:assert/strict";
import { screenParties, screenSanctions } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import type { ListedParty, SanctionsLists } from "../src/sanctions-lists";
import { fiveReads } from "./sanctions-fixtures";

// Review of the invisible-character fix, 2026-12-06: (1) symbols that Unicode compatibility folds to letters (circled, parenthesised
// and squared letters) were deleted instead of folded; (2) with a wallet in the field the name was overwritten by its stripped form, so
// the split reading was never scored; (3) the 24-word cap counted one reading while the matcher cut another, so words were dropped.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "individual", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const listed = [party("16692", "SECHIN, Igor Ivanovich"), party("24306", "VEKSELBERG, Viktor Feliksovich")];
const L = (): SanctionsLists => ({ parties: listed, editions: [], unavailable: [], not_screened: [], wallets_complete: true });
const subject = (name: string) => ({ name, dob_year: null, kind: null, wallet: null });

const reads = fiveReads();
reads[0]!.parties.push(...listed);
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
const original = globalThis.fetch;
globalThis.fetch = (async (url: string) => String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
test.after(() => { globalThis.fetch = original; });

test("1. circled, parenthesised and squared letters are letters, not symbols to delete", async () => {
  const forms = ["Ⓘⓖⓞⓡ Ⓢⓔⓒⓗⓘⓝ", "Ⓥiktor Vekselberg", "Igor Ⓢechin", "🄸🄶🄾🅁 🅂🄴🄲🄷🄸🄽", "Viktor Veksel⒝erg", "Ⓘⓖⓞⓡ Sechin"];
  for (const f of forms) {
    const m = screenParties(subject(f), L());
    assert.ok((m[0]?.score ?? 0) >= 0.95, `${f} scored ${m[0]?.score}`);
  }
  assert.equal((await screenSanctions("", "Ⓘⓖⓞⓡ Ⓢⓔⓒⓗⓘⓝ")).verdict, "match");
});

test("2. beside a wallet, a name with an invisible character is still scored in both readings", async () => {
  const wallet = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
  for (const name of ["Igor⠀Sechin", "IgorㅤSechin", "Vik​tor Vekselberg"]) {
    for (const [q, p] of [["", `${name} ${wallet}`], ["", `${name}, wallet ${wallet}`], [`Screen ${name} and wallet ${wallet} for sanctions`, ""]] as const) {
      const r = await screenSanctions(q, p);
      assert.equal(r.verdict, "match", `${JSON.stringify(name)} | ${q} | ${p}`);
    }
  }
  // A blank inside the wallet is part of the wallet, and is removed from the name too.
  const r = await screenSanctions("", `Igor Sechin 1A1zP1eP5QGefi2DMPTfㅤTL5SLmv7DivfNa`);
  assert.equal(r.verdict, "match");
});

test("3. a name over the word cap in any reading is refused, not truncated", async () => {
  const filler = Array.from({ length: 13 }, (_, i) => `abㅤc${String.fromCharCode(100 + i)}`).join(" ");
  const r = await screenSanctions("", `Igor Sechin ${filler}`);
  assert.equal(r.verdict, "unknown");
  assert.equal(r.error, "subject_too_long");
  // The same name without blanks is under the cap and is screened.
  assert.notEqual((await screenSanctions("", `Igor Sechin ${filler.split("ㅤ").join("")}`)).error, "subject_too_long");
});
