import { test } from "node:test";
import assert from "node:assert/strict";
import { screenSanctions, screeningSubject } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import type { ListedParty } from "../src/sanctions-lists";
import { fiveReads } from "./sanctions-fixtures";

// Findings of the automated security review of 2026-12-06, each reproduced on the code before the fix:
// 1. a name beside a wallet in one field was blanked with the wallet, and the wallet alone was cleared;
// 2. bech32 and cashaddr addresses are case-insensitive (one case only), but were compared exactly and not recognised in capitals;
// 3. a name of more than 24 words was not refused when a wallet was present, and a truncated name was screened.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "individual", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const BECH32 = "bc1qfg4gfg0y6t6xjnpmlhuwx5k0wlw6nmfzxn2psc";
const CASHADDR = "qq3vlashthktqpeppuv7trmw070e3mydgq63zq348v";
const reads = fiveReads();
reads[0]!.parties.push(
  party("16692", "SECHIN, Igor Ivanovich", { aliases: ["SECHIN, Igor"] }),
  party("40488", "ZIMENKOV, Jonatan", { wallets: [`XBT ${BECH32}`] }),
  party("31212", "SOUTHFRONT", { type: "entity", wallets: [`BCH ${CASHADDR}`] }),
);
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
const original = globalThis.fetch;
globalThis.fetch = (async (url: string) => String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;
test.after(() => { globalThis.fetch = original; });

const CLEAN = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";

test("1. a listed name in the same field as an unlisted wallet is still screened", async () => {
  for (const [q, p] of [["", `Igor Sechin ${CLEAN}`], ["", `Igor Sechin, wallet ${CLEAN}`], ["", `${CLEAN} Igor Sechin`],
    [`Screen Igor Sechin and wallet ${CLEAN} for sanctions`, ""], [`Screen 'Igor Sechin ${CLEAN}'`, ""]] as const) {
    const r = await screenSanctions(q, p);
    assert.equal(r.verdict, "match", `${q} | ${p}`);
    assert.equal(r.closest!.id, "16692");
  }
  // A wallet alone is still a wallet screen, and the wallet words are not a name.
  const alone = await screenSanctions("", `wallet ${CLEAN}`);
  assert.equal(alone.verdict, "no_match");
  assert.equal(alone.subject_type, "wallet");
  const innocent = await screenSanctions("", `Maria Lopez ${CLEAN}`);
  assert.equal(innocent.verdict, "no_match");
  assert.match(innocent.reason, /not among the digital currency addresses/);
});

test("2. bech32 and cashaddr addresses are found in either single case, and a mixed-case one is not that address", async () => {
  for (const a of [BECH32, BECH32.toUpperCase(), CASHADDR, CASHADDR.toUpperCase(), `bitcoincash:${CASHADDR}`, `BITCOINCASH:${CASHADDR.toUpperCase()}`]) {
    assert.ok(screeningSubject("", a).wallet, `recognised ${a}`);
    const r = await screenSanctions("", a);
    assert.equal(r.verdict, "match", a);
    assert.equal(r.subject_type, "wallet");
  }
  const mixed = `${BECH32.slice(0, 20).toUpperCase()}${BECH32.slice(20)}`;
  assert.notEqual((await screenSanctions("", mixed)).verdict, "match", "BIP-173: a mixed-case bech32 string is invalid");
  // Base58 stays case-sensitive: the lower-cased form of a base58 address is another string.
  assert.notEqual((await screenSanctions("", CLEAN.toLowerCase())).verdict, "match");
});

test("3. a name of more than 24 words is refused, also when a wallet is present", async () => {
  const long = `Igor Sechin ${Array.from({ length: 30 }, (_, i) => `Word${String.fromCharCode(97 + (i % 26))}`).join(" ")}`;
  for (const [q, p] of [["", `${long} ${CLEAN}`], [`Screen ${long} wallet ${CLEAN} for sanctions`, ""]] as const) {
    const r = await screenSanctions(q, p);
    assert.equal(r.verdict, "unknown", `${q.slice(0, 30)}|${p.slice(0, 30)}`);
    assert.equal(r.error, "subject_too_long");
  }
  // A listed wallet in the same request is still reported.
  assert.equal((await screenSanctions("", `${long} ${BECH32}`)).verdict, "match");
});
