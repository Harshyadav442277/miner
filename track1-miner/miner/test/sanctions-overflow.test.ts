import { test } from "node:test";
import assert from "node:assert/strict";
import { assemble, parseOfac, DIRECT_FILES, type Fetched } from "../src/sanctions-lists";
import { decodeIndex, encodeIndex } from "../src/sanctions-index";
import { fiveReads } from "./sanctions-fixtures";

// SDN.CSV cuts Remarks at 1,000 characters; the rest of each long remark is a row of SDN_COMMENTS.CSV (same id), and a cut
// can fall inside an address or right after its chain code. 554 of the 1,082 listed digital currency addresses were missing
// on 2026-12-06 because the miner read only SDN.CSV.
const HEAD = "Secondary sanctions risk: See Section 11; Digital Currency Address - XBT 1GqChmWqGtsaLrGbHfgdrV5Nkvahtjjuxr; alt. Digital Currency Address - XBT 18Ke1QWE9nQfXuhJijHggZuPJ5ZYxapoBK; alt. Digital Currency Address - TRX TSbGiFzG9xFXUYgGA6RwbS3j";
const row = (id: string, name: string, remarks: string): string => `${id},"${name}",-0- ,"CYBER2",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"${remarks}"`;

test("an address cut in the middle by the remarks limit is completed from the comments file", () => {
  const comments = `30518,"vKNpeA4c3R; alt. Digital Currency Address - XBT 1B64QRxfefkm0fl2zdj68abcd"`;
  const [p] = parseOfac(row("30518", "SECONDEYE SOLUTION", HEAD), "", "OFAC SDN", comments);
  assert.deepEqual(p!.wallets, [
    "XBT 1GqChmWqGtsaLrGbHfgdrV5Nkvahtjjuxr",
    "XBT 18Ke1QWE9nQfXuhJijHggZuPJ5ZYxapoBK",
    "TRX TSbGiFzG9xFXUYgGA6RwbS3jvKNpeA4c3R",
    "XBT 1B64QRxfefkm0fl2zdj68abcd",
  ]);
});

test("a cut right after the chain code still yields the address from the comments", () => {
  const sdn = row("40488", "ZIMENKOV, Jonatan", "Gender Male; Digital Currency Address - XBT ");
  const comments = `40488,"bc1qfg4gfg0y6t6xjnpmlhuwx5k0wlw6nmfzxn2psc; Linked To: X."`;
  const [p] = parseOfac(sdn, "", "OFAC SDN", comments);
  assert.deepEqual(p!.wallets, ["XBT bc1qfg4gfg0y6t6xjnpmlhuwx5k0wlw6nmfzxn2psc"]);
});

test("without a comments row the remarks are read as before, and other ids are untouched", () => {
  const sdn = [row("1", "A", "Digital Currency Address - ETH 0x1111111111111111111111111111111111111111"), row("2", "B", "x")].join("\r\n");
  const ps = parseOfac(sdn, "", "OFAC SDN", `2,"; Digital Currency Address - TRX TNiq9AXBp9EjUqhDhrwrfvAA8U3GUQZH81"`);
  assert.deepEqual(ps[0]!.wallets, ["ETH 0x1111111111111111111111111111111111111111"]);
  assert.deepEqual(ps[1]!.wallets, ["TRX TNiq9AXBp9EjUqhDhrwrfvAA8U3GUQZH81"]);
});

test("the direct read needs the comments files: without them the list is unread, never a partial wallet screen", () => {
  const text = (s: string): Fetched => ({ text: s, finalUrl: "https://x/2026-12-01/f" });
  const many = Array.from({ length: 1_100 }, (_, i) => row(String(100 + i), `N ${i}`, "x")).join("\r\n");
  const alt = `100,1,"aka","ALIAS ONE",-0- `;
  const ok = { sdn: text(many), alt: text(alt), sdnComments: text(""), cons: null, consAlt: null, consComments: null, un: null } as Record<keyof typeof DIRECT_FILES, Fetched>;
  assert.deepEqual(assemble(ok).reads.map((r) => r.list), ["OFAC SDN"]);
  const missing = { ...ok, sdnComments: null } as Record<keyof typeof DIRECT_FILES, Fetched>;
  assert.ok(assemble(missing).failed.includes("OFAC SDN"));
  assert.ok(!assemble(missing).reads.some((r) => r.list === "OFAC SDN"));
});

test("an index says whether its wallets are complete; an index from before the comments file is not", () => {
  const built = encodeIndex(fiveReads(), [], new Date().toISOString());
  assert.equal(decodeIndex(built, Date.now())!.wallets_complete, true);
  const old = JSON.parse(JSON.stringify(built)) as Record<string, unknown>;
  delete old.wc;
  assert.equal(decodeIndex(old, Date.now())!.wallets_complete, false);
});
