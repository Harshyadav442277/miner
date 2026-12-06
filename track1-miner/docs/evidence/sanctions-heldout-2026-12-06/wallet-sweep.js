// node wallet-sweep.js <replica miner dir> <index.json> <raw data dir> <out.json>
// Every digital currency address in the RAW SDN.CSV + SDN_COMMENTS.CSV (parsed here, independently of the miner) goes through the
// /sanctions-screen route: it must be a match with the right SDN id. Each address is also changed in its last character: that string
// is not a listed address and must not be a match.
const fs = require("fs");
const path = require("path");
const [root, indexFile, dataDir, outFile] = process.argv.slice(2);
process.env.SANCTIONS_INDEX_URL = "http://index.local/sanctions-index.json";
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => String(url) === process.env.SANCTIONS_INDEX_URL
  ? new Response(fs.readFileSync(indexFile), { status: 200 }) : realFetch(url, opts);
const { MISSION_ROUTES } = require(path.join(root, "dist-test/src/mission-routes.js"));
const run = (name) => MISSION_ROUTES["/sanctions-screen"].run("", (...n) => (n.includes("name") ? name : ""));

function parseCsv(text) {
  const rows = []; let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') q = false; else field += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(field); field = ""; if (row.some((f) => f.trim())) rows.push(row); row = []; }
    else field += c;
  }
  row.push(field); if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}
const sdn = parseCsv(fs.readFileSync(path.join(dataDir, "SDN.CSV"), "latin1"));
const com = new Map(parseCsv(fs.readFileSync(path.join(dataDir, "SDN_COMMENTS.CSV"), "latin1")).map((r) => [r[0].trim(), r[1]]));
const re = /Digital Currency Address - ([A-Z0-9]+) ([A-Za-z0-9]+)/g;
const listed = [];
for (const r of sdn) for (const m of ((r[11] || "") + (com.get(r[0].trim()) || "")).matchAll(re)) listed.push({ id: r[0].trim(), chain: m[1], addr: m[2] });
const mutate = (a) => { const last = a[a.length - 1]; const alt = /[0-9]/.test(last) ? "A" : "7"; return a.slice(0, -1) + (last === alt ? "B" : alt); };

(async () => {
  const stat = { total: listed.length, matched_right_id: 0, matched_wrong_id: [], not_matched: [], mutants_matched: [], by_chain: {} };
  for (const w of listed) {
    const r = await run(w.addr);
    const ok = r.verdict === "match" && r.closest && r.closest.id === w.id;
    // two listed parties can share one address (SDN ids differ): accept any listed owner of the address
    const anyOwner = r.verdict === "match" && listed.some((x) => x.addr.toLowerCase() === w.addr.toLowerCase() && x.id === r.closest.id);
    const c = (stat.by_chain[w.chain] ||= { n: 0, ok: 0 });
    c.n++;
    if (ok || anyOwner) { stat.matched_right_id++; c.ok++; }
    else if (r.verdict === "match") stat.matched_wrong_id.push({ ...w, got: r.closest.id });
    else stat.not_matched.push({ ...w, verdict: r.verdict });
    const mu = mutate(w.addr);
    if (!listed.some((x) => x.addr.toLowerCase() === mu.toLowerCase())) {
      const r2 = await run(mu);
      if (r2.verdict === "match" && !(r2.closest && listed.some((x) => x.addr === mu))) stat.mutants_matched.push({ addr: w.addr, mutant: mu });
    }
  }
  fs.writeFileSync(outFile, JSON.stringify(stat, null, 1));
  console.log(JSON.stringify({ total: stat.total, matched_right_id: stat.matched_right_id, matched_wrong_id: stat.matched_wrong_id.length, not_matched: stat.not_matched.length, mutants_matched: stat.mutants_matched.length }));
  console.log(JSON.stringify(stat.by_chain));
})();
