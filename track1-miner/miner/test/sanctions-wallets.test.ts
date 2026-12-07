import { test } from "node:test";
import assert from "node:assert/strict";
import { screenSanctions, screeningSubject } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import type { ListedParty } from "../src/sanctions-lists";
import { fiveReads } from "./sanctions-fixtures";

// Addresses are the ones OFAC lists on 2026-12-06 (SDN.CSV and SDN_COMMENTS.CSV), one per chain the SDN file carries.
const LISTED: Array<[string, string]> = [
  ["XBT", "12aNKp2iDKuhEde2YfPdd4DFGenRUTKupL"], ["XBT", "bc1qfg4gfg0y6t6xjnpmlhuwx5k0wlw6nmfzxn2psc"],
  ["TRX", "TNiq9AXBp9EjUqhDhrwrfvAA8U3GUQZH81"], ["USDT", "TDNKsLvsY2iSznyghddXz7ZDRc4X3191Z8"],
  ["XMR", "44dZUJ7w1T3fKAvFW8XyXUVoAGSbFvXef2wcbnsjNKGWYorpLJBjth5VKSFhLGkpYKJb2J341tdZHBnbpv72WL7e8zuxfR2"],
  ["SOL", "42RLPACwZPx3vYYmxSueqsogfynBDqXK298EDsNoyoHi"], ["SOL", "Fc1EwQUZyTEagaDvA1utHXCcZNyG1x2PLt2DfNu1cJdH"],
  ["LTC", "LaizKtS5DUhPuP1nTQcc83MS7HwK6vk85z"], ["XRP", "rnXyVQzgxZe7TR1EPzTkGj2jxH4LMJYh66"],
  ["DOGE", "DHzAVdEoL3PjGeLWNdEJwwMA1CeQ9J9Cpo"], ["DASH", "XnPFsRWTaSgiVauosEwQ6dEitGYXgwznz2"],
  ["ZEC", "t1g7wowvQ8gn2v8jrU1biyJ26sieNqNsBJy"], ["BNB", "bnb136ns6lfw4zs5hg4n85vdthaad7hq5m4gtkgf23"],
  ["BCH", "qq3vlashthktqpeppuv7trmw070e3mydgq63zq348v"], ["ETH", "0x9697749A9e8D6C119D8EEb0d6268a1b99C40684c"],
];

function indexBody(complete: boolean): string {
  const reads = fiveReads();
  const party = (i: number, w: string): ListedParty => ({ list: "OFAC SDN", id: String(90_000 + i), name: `WALLET HOLDER ${i}`, aliases: [], type: "entity",
    programs: ["CYBER2"], dob_years: [], nationalities: [], listed_on: null, wallets: [w], url: null });
  reads[0]!.parties.push(...LISTED.map(([c, a], i) => party(i, `${c} ${a}`)));
  const ix = encodeIndex(reads, [], new Date().toISOString());
  if (!complete) delete (ix as { wc?: 1 }).wc;
  return JSON.stringify(ix);
}

let body = indexBody(true);
const original = globalThis.fetch;
globalThis.fetch = (async (url: string) => String(url).endsWith("/sanctions-data/sanctions-index.json")
  ? new Response(body, { status: 200, headers: { "content-type": "application/json" } }) : new Response("", { status: 503 })) as typeof globalThis.fetch;

test("every chain's listed address is recognised as a wallet in a plain name field", () => {
  for (const [chain, a] of LISTED) assert.equal(screeningSubject("", a).wallet, a, `${chain} ${a}`);
});

test("every listed address is a match with its listing, whatever the chain", async () => {
  for (const [chain, a] of LISTED) {
    const r = await screenSanctions("", a);
    assert.equal(r.verdict, "match", `${chain} ${a}`);
    assert.equal(r.subject_type, "wallet");
    assert.match(r.matches[0]!.name, /^WALLET HOLDER/);
  }
});

test("an address is read from a sentence, and a hex address matches in any letter case", async () => {
  assert.equal((await screenSanctions("Is wallet TNiq9AXBp9EjUqhDhrwrfvAA8U3GUQZH81 on a sanctions list?")).verdict, "match");
  assert.equal((await screenSanctions("", "0x9697749a9e8d6c119d8eeb0d6268a1b99c40684c")).verdict, "match");
  assert.equal((await screenSanctions("", "0x9697749A9E8D6C119D8EEB0D6268A1B99C40684C")).verdict, "match");
});

test("a base58 address is case-sensitive and exact: a changed string is not the listed address", async () => {
  for (const a of ["12aNKp2iDKuhEde2YfPdd4DFGenRUTKupM", "42rlpaczwpx3vyymxsueqsogfynbdqxk298edsnoyohi", "42RLPACwZPx3vYYmxSueqsogfynBDqXK298EDsNoyoHI",
    "TNiq9AXBp9EjUqhDhrwrfvAA8U3GUQZH82"]) {
    const r = await screenSanctions("", a);
    assert.notEqual(r.verdict, "match", a);
  }
});

test("an unlisted address of each family is a clearance of the wallet, never a name screen", async () => {
  for (const a of ["1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "So11111111111111111111111111111111111111112", "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
    "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", "TLsV52sRDL79HXGGm9yzwKibb6BeruhUzy"]) {
    const r = await screenSanctions("", a);
    assert.equal(r.subject_type, "wallet", a);
    assert.equal(r.verdict, "no_match", a);
    assert.match(r.reason, /digital currency addresses/);
  }
});

test("walletListing answers for /fraud-check from the same lists, with the same case rules", async () => {
  const { walletListing } = await import("../src/sanctions");
  assert.equal((await walletListing("0x9697749a9e8d6c119d8eeb0d6268a1b99c40684c")).listed, true);
  assert.equal((await walletListing("TNiq9AXBp9EjUqhDhrwrfvAA8U3GUQZH81")).listed, true);
  assert.equal((await walletListing("TNiq9AXBp9EjUqhDhrwrfvAA8U3GUQZH82")).listed, false);
});

test("a long random word without digits is a name, not a wallet", () => {
  assert.equal(screeningSubject("", "Pneumonoultramicroscopicsilicovolcanoconiosis").wallet, null);
});

test("a listed address inside prose that also names a listed party reports the wallet; an unlisted one lets the name be screened", async () => {
  const hit = await screenSanctions("Screen Viktor Bout and wallet 12aNKp2iDKuhEde2YfPdd4DFGenRUTKupL", "Viktor Bout");
  assert.equal(hit.verdict, "match");
  const unlisted = await screenSanctions("Screen Viktor Bout and wallet 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "Viktor Bout");
  assert.equal(unlisted.verdict, "match", "an unlisted wallet must not hide a listed name");
  assert.equal(unlisted.closest!.name, "BOUT, Viktor Anatolijevitch");
});

test("an index built before the overflow file never clears a wallet, but still finds the listed ones it has", async (t) => {
  const keep = body;
  t.after(() => { body = keep; });
  body = indexBody(false);
  // A fresh instance reads the new index: the module caches the lists for six hours, so reload the module for this case.
  const cacheKeys = Object.keys(require.cache).filter((k) => k.includes("sanctions"));
  for (const k of cacheKeys) delete require.cache[k];
  const fresh = require("../src/sanctions") as typeof import("../src/sanctions");
  const miss = await fresh.screenSanctions("", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa");
  assert.equal(miss.verdict, "unknown");
  assert.equal(miss.error, "wallet_list_incomplete");
  assert.match(miss.reason, /not a clearance/);
  const hit = await fresh.screenSanctions("", "12aNKp2iDKuhEde2YfPdd4DFGenRUTKupL");
  assert.equal(hit.verdict, "match");
  const name = await fresh.screenSanctions("", "Viktor Bout");
  assert.equal(name.verdict, "match", "names are unaffected");
});

test.after(() => { globalThis.fetch = original; });
