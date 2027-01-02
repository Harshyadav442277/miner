#!/usr/bin/env node
/**
 * Writes src/bundled-lists.json: the bundled copy of the three address and site lists, used when the live copy cannot be read.
 *   node tools/build-lists.mjs
 * OFAC wallets come from this repository's own daily index of the US Treasury's SDN file (public domain). The reported-scam
 * addresses and sites are MyEtherWallet's ethereum-lists (MIT licence, notice kept in the file).
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const INDEX = "https://raw.githubusercontent.com/Harshyadav442277/miner/sanctions-data/sanctions-index.json";
const MEW = "https://raw.githubusercontent.com/MyEtherWallet/ethereum-lists/master/src";
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json(); };
const [index, addresses, urls] = await Promise.all([get(INDEX), get(`${MEW}/addresses/addresses-darklist.json`), get(`${MEW}/urls/urls-darklist.json`)]);

const ofac = {};
for (const row of index.p) {
  const list = index.lists[row[0]];
  if (!list.n.startsWith("OFAC")) continue;
  for (const w of row[9] || []) {
    const address = w.split(" ")[1]?.toLowerCase();
    if (/^0x[0-9a-f]{40}$/.test(address ?? "")) ofac[address] = [row[2], (row[5] || []).map((i) => index.s[i]).join(", "), row[1]];
  }
}
const reported = Object.fromEntries(addresses.filter((x) => /^0x[0-9a-f]{40}$/i.test(x.address)).map((x) => [x.address.toLowerCase(), [x.comment.slice(0, 160), x.date ?? ""]]));
const host = (s) => s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
const sites = [...new Set(urls.map((x) => host(x.id)).filter((h) => h.includes(".")))].sort();
if (Object.keys(ofac).length < 50 || Object.keys(reported).length < 500 || sites.length < 1500) throw new Error("a list looks incomplete; nothing written");

const out = { built_at: index.built_at, ofac_published: index.lists.find((l) => l.n === "OFAC SDN").pub, notice: "reported, sites: ethereum-lists, Copyright (c) MyEtherWallet, MIT License", ofac, reported, sites };
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "bundled-lists.json"), JSON.stringify(out));
console.log(`OFAC wallets ${Object.keys(ofac).length}, reported addresses ${Object.keys(reported).length}, reported sites ${sites.length}`);
