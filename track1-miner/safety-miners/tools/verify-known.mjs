#!/usr/bin/env node
/** Checks that every listed contract and token has code on the networks it is listed for. Run `npm run build` first. */
import { CHAINS } from "../dist/src/chains.js";
import { KNOWN_CONTRACTS } from "../dist/src/lists.js";
import { code, read } from "../dist/src/rpc.js";
import { hexToString } from "viem";
let bad = 0;
await Promise.all(Object.values(CHAINS).map(async (c) => {
  for (const [address, name, only] of KNOWN_CONTRACTS) if (only ? only === c.name : true) { const has = (await code(c, address)) !== "0x"; if (!has) console.log(`${only ? "MISSING" : "absent "} ${c.name} ${name} ${address}`); if (!has && only) bad++; }
  for (const t of c.tokens) {
    const [d, s] = await Promise.all([read(c, t.address, "0x313ce567"), read(c, t.address, "0x95d89b41")]);
    const symbol = s ? hexToString(`0x${s.slice(130)}`).replace(/\0/g, "").trim() : "?";
    if (Number(d) !== t.decimals || symbol.toUpperCase() !== t.symbol) { console.log(`CHECK   ${c.name} ${t.symbol}: on chain ${symbol}, ${Number(d)} decimals`); if (Number(d) !== t.decimals) bad++; }
  }
  for (const r of [...c.v2Routers.map((x) => x.address), ...(c.v3 ? [c.v3.quoter, c.v3.router] : [])]) if ((await code(c, r)) === "0x") { console.log(`MISSING ${c.name} router ${r}`); bad++; }
}));
console.log(bad ? `${bad} problems` : "all listed contracts and tokens check out");
