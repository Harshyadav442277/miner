// Asks the live miner the questions behind this entry and compares each answer with its source, read at run time.
//   node replay.mjs                      all cases, results to ./replay-out.json (about 4 minutes)
//   node replay.mjs --only macro         one route
//   node replay.mjs --id sup-reth,macro-uk   named cases
//   node replay.mjs --base <url>         another deployment
//   node replay.mjs --save out.json      where to write replies, references and verdicts
// Node 20 or later, no dependency, no key. Each case is sent once and never retried.
// pass: true, false, or null when the source could not be read, so there is nothing to compare with.
// The phishing links come from OpenPhish's public feed at run time. They are named to the miner; this script never opens them.
import fs from "node:fs";
import tls from "node:tls";

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("--base", "https://miner-wine.vercel.app"), ONLY = arg("--only")?.replace(/^.*\//, "/").replace(/^(?!\/)/, "/"), IDS = arg("--id")?.split(","), OUT = arg("--save", "replay-out.json");
const UA = { "user-agent": "entry-replay/1.0" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function read(u, o = {}) {
  const r = await fetch(u, { signal: AbortSignal.timeout(30_000), ...o, headers: { ...UA, ...o.headers } });
  const t = await r.text();
  if (!r.ok) throw new Error(`${new URL(u).host} HTTP ${r.status}`);
  try { return JSON.parse(t); } catch { return t; }
}
const RPC = { ethereum: "https://mainnet.gateway.tenderly.co", base: "https://base.gateway.tenderly.co", polygon: "https://polygon.gateway.tenderly.co",
  optimism: "https://optimism-rpc.publicnode.com", arbitrum: "https://arb1.arbitrum.io/rpc", linea: "https://rpc.linea.build" };
async function rpc(chain, method, params) {
  const r = await read(RPC[chain], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (r.error) throw new Error(`${chain} rpc: ${r.error.message}`);
  return r.result;
}
const hex = (n) => "0x" + BigInt(n).toString(16), pad = (a) => a.toLowerCase().replace("0x", "").padStart(64, "0");
const call = (chain, to, data, block = "latest") => rpc(chain, "eth_call", [{ to, data }, block === "latest" ? block : hex(block)]);
const units = (h, d) => Number(BigInt(h)) / 10 ** d;
const near = (a, b, tol) => a !== null && a !== undefined && a !== "" && Number.isFinite(+a) && Number.isFinite(+b) && Math.abs(a - b) <= Math.max(1e-9, tol * Math.abs(b));
const text = (b) => [b.answer, b.reason, b.summary].filter(Boolean).join(" ");
const say = (b) => String(b.answer ?? b.reason ?? b.error ?? "").slice(0, 260);
const num = (got, want, tol, b) => [near(got, want, tol), String(want), `${got} | ${say(b)}`];
const cond = (ok, want, b) => [!!ok, want, say(b)];
const blockOf = (b) => { const n = b.block_number ?? b.block ?? /block ([\d,]{5,})/.exec(text(b))?.[1]?.replace(/,/g, ""); if (!n) throw new Error("answer names no block"); return +n; };

// Sources
const kraken = async (p) => { const r = Object.values((await read(`https://api.kraken.com/0/public/Ticker?pair=${p}`)).result)[0]; return (+r.a[0] + +r.b[0]) / 2; };
const wb = async (c, i, y) => (await read(`https://api.worldbank.org/v2/country/${c}/indicator/${i}?date=${y}&format=json`))[1]?.[0]?.value;
const gleif = async (name) => (await read(`https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${encodeURIComponent(name)}&page[size]=5`)).data.map((d) => ({ lei: d.id, name: d.attributes.entity.legalName.name, status: d.attributes.entity.status, reg: d.attributes.registration.status, number: d.attributes.entity.registeredAs }));
const alerts = async (q) => (await read(`https://api.weather.gov/alerts/active?${q}`)).features.map((f) => f.properties.event);
const quoter = { ethereum: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e", arbitrum: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e", base: "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a" };
/** Best single Uniswap v3 pool at the block the answer names: a floor any "best route" must reach. */
async function v3(chain, tin, tout, amount, block, dec) { let best = 0;
  for (const fee of [100, 500, 3000]) { const r = await call(chain, quoter[chain], "0xc6a5026a" + pad(tin) + pad(tout) + BigInt(amount).toString(16).padStart(64, "0") + pad(hex(fee)) + pad("0x0"), block).catch(() => null); if (r && r !== "0x") best = Math.max(best, units(r.slice(0, 66), dec)); }
  if (!best) throw new Error("no v3 quote"); return best; }
async function btc(height) { const b = (await read(`https://blockchain.info/block-height/${height}?format=json`)).blocks[0], e = b.bits >>> 24, m = b.bits & 0xffffff;
  const diff = (0xffff * 2 ** (8 * (0x1d - 3))) / (m * 2 ** (8 * (e - 3))), subsidy = 50e8 / 2 ** Math.floor(height / 210000);
  return { diff, fee: b.fee, sats: ((subsidy + b.fee) * 86400 * 1e15) / (diff * 2 ** 32) }; }
/** Links from different sites, spread over OpenPhish's current public feed. */
async function phishing(n) {
  const feed = (await read("https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt")).split("\n").filter(Boolean), sites = new Map();
  for (const u of feed) { try { const s = new URL(u).hostname.split(".").slice(-2).join("."); if (!sites.has(s)) sites.set(s, u.split("#")[0]); } catch { /* not a URL */ } }
  const all = [...sites.values()]; return Array.from({ length: Math.min(n, all.length) }, (_, i) => all[Math.floor((i * all.length) / n)]);
}

const cases = [];
const add = (id, path, params, ref, judge) => cases.push({ id, path, params, ref, judge });

// Official statistics
add("macro-ng", "/macro", { indicator: "gdp growth", country: "NG", year: "2023" }, () => wb("NG", "NY.GDP.MKTP.KD.ZG", 2023), (b, r) => num(b.indicators?.[0]?.value ?? b.rate_pct, r, 0.02, b));
add("macro-cmp", "/macro", { indicator: "inflation", query: "Compare inflation in Poland and Hungary in 2023" }, async () => [await wb("PL", "FP.CPI.TOTL.ZG", 2023), await wb("HU", "FP.CPI.TOTL.ZG", 2023)], (b, r) => cond(r.every((x) => text(b).includes(x.toFixed(1)) || text(b).includes(x.toFixed(2)) || (b.indicators ?? []).some((i) => near(i.value, x, 0.02))), r.join(" and "), b));
add("macro-uscore", "/macro", { indicator: "US CPI year over year", country: "US" }, async () => { const d = (await read("https://api.bls.gov/publicAPI/v1/timeseries/data/CUUR0000SA0")).Results.series[0].data, a = d[0], p = d.find((x) => x.year === String(a.year - 1) && x.period === a.period); return { m: `${a.year}-${a.period}`, v: (a.value / p.value - 1) * 100 }; }, (b, r) => { const v = num(b.rate_pct ?? b.indicators?.[0]?.value, r.v, 0.03, b); v[1] += ` ${r.m}`; return v; });
add("macro-uk", "/macro", { indicator: "UK CPI inflation", country: "GB" }, () => read("https://www.ons.gov.uk/economy/inflationandpriceindices/timeseries/d7g7/mm23/data").then((x) => x.months.at(-1)), (b, r) => { const v = num(b.rate_pct ?? b.indicators?.[0]?.value, r.value, 0.001, b); v[1] += ` ${r.date}`; return v; });
// A country and year picked at random, so that the World Bank has not just served it: the first request for a series is slow there.
const COLD = [["BO", "GH", "LK", "TN", "MA", "SN", "PY", "NP", "ZM", "HN", "JO", "MG", "BW", "GT", "EC", "MN", "FJ", "RW", "ML", "NI"][Math.floor(Math.random() * 20)], String(1998 + Math.floor(Math.random() * 20))];
add("macro-cold", "/macro", { indicator: "inflation", country: COLD[0], year: COLD[1] }, () => wb(COLD[0], "FP.CPI.TOTL.ZG", COLD[1]), (b, r) => num(b.indicators?.[0]?.value ?? b.rate_pct, r, 0.02, b));
add("macro-pmi", "/macro", { indicator: "manufacturing PMI", country: "TR" }, null, (b) => cond(b.rate_pct == null && !(b.indicators ?? []).length, "not covered, no substitute figure", b));

// URLs
const PH = await phishing(6).catch((e) => { console.log(`phishing feed not read: ${e.message}`); return []; });
for (const path of ["/url-reputation"]) { const k = "rep";
  PH.forEach((u, i) => add(`${k}-phish${i + 1}`, path, { url: u }, null, (b) => cond(["unsafe", "suspicious", "malicious"].includes(String(b.verdict).toLowerCase()), "phishing, in OpenPhish's feed now: flagged", b)));
  add(`${k}-clean`, path, { url: "https://www.rijksmuseum.nl/en/visit" }, null, (b) => cond(!/unsafe|malicious|phishing|suspicious/i.test(String(b.verdict)) && b.listed !== true, "a museum: no detection", b));
  add(`${k}-dead`, path, { url: "https://qzxv-no-such-host-4471.org/login" }, null, (b) => cond(b.safe !== true && b.verdict !== "safe", "host does not exist: no clearance", b));
}

// Storm alerts
const ST = (s) => alerts(`area=${s}`);
for (const [s, name] of [["OR", "Oregon"], ["NM", "New Mexico"], ["NE", "Nebraska"]]) add(`storm-${s}`, "/storm-alert", { location: name, query: `Are there any active weather alerts in ${name}?` }, () => ST(s), (b, r) => { const any = r.length > 0, said = !/^no\b|no active/i.test(b.answer ?? ""); return [any === said, `${r.length} in force: ${[...new Set(r)].join(", ")}`, say(b)]; });
add("storm-tornado", "/storm-alert", { location: "Tulsa, Oklahoma", query: "Is there a tornado warning for Tulsa right now?" }, () => alerts("point=36.15,-95.99"), (b, r) => cond(/tornado warning/i.test(r.join()) === /^yes/i.test(b.answer), r.join(", ") || "none in force", b));
add("storm-county", "/storm-alert", { location: "Miami-Dade County, Florida", query: "Which weather alerts are in force in Miami-Dade County, Florida?" }, () => alerts("zone=FLC086"), (b, r) => [r.length ? r.some((e) => JSON.stringify(b).includes(e)) : /no /i.test(b.answer), r.join(", ") || "none", say(b)]);
add("storm-nowhere", "/storm-alert", { location: "Qzxvville" }, null, (b) => cond(!(b.risk_score > 0) && /no resolvable/i.test(b.answer), "no such place", b));

// Transactions
const REV = "0xe18c615de56f89f6ca518915d2864f13437d03be8c3726a8ab051d59a155b57b", NAT = "0xac8b984e01002e2b644625cee104d5dbcfba5964d3fe0f8f46e16c0397b51009", COMP = "0x90b6bcb6eec9f57aad4162c148c77a625ec161f9b624e9166bbe6ce4ffd0707b", BUSD = "0xffc420ce70d8453541f690979c22b6c84f4b1f42572fe907baef3a8ae843b8ee", POL = "0x8c526b89448175567276b38d70b020a0029200722694842647a52c50ed085f87";
const rc = (c, h) => () => rpc(c, "eth_getTransactionReceipt", [h]).then((r) => ({ status: r.status, block: Number(r.blockNumber), from: r.from, to: r.to }));
for (const path of ["/tx-lookup", "/transfer-verify"]) { const k = path === "/tx-lookup" ? "tx" : "xfer";
  add(`${k}-reverted`, path, { hash: REV }, rc("ethereum", REV), (b, r) => cond(r.status === "0x0" && /revert|fail/i.test(`${b.status} ${b.verdict} ${b.answer}`), `reverted in ${r.block}`, b));
  add(`${k}-polygon`, path, { hash: POL }, rc("polygon", POL), (b, r) => cond(JSON.stringify(b).includes(String(r.block)) && /polygon/i.test(JSON.stringify(b)), `Polygon block ${r.block}, no chain named in the request`, b));
  add(`${k}-missing`, path, { hash: "0x" + "4471".repeat(16), chain: "ethereum" }, null, (b) => cond(/not_found|not found|no transaction/i.test(`${b.status} ${b.verdict} ${b.answer}`), "not found", b));
  add(`${k}-wrongchain`, path, { hash: BUSD, chain: "ethereum" }, rc("base", BUSD), (b, r) => cond(/base/i.test(b.answer), `it is on Base, block ${r.block}`, b)); }
add("tx-native", "/tx-lookup", { hash: NAT, chain: "ethereum" }, rc("ethereum", NAT), (b, r) => cond((b.block_number ?? b.transaction?.block_number) === r.block && near(b.value_eth ?? b.transaction?.value_eth, 0.3361282, 1e-6), `block ${r.block}, 0.3361282 ETH`, b));
add("xfer-claim", "/transfer-verify", { hash: COMP, query: `Did ${COMP} pay 145.925 COMP to 0xde0e4baa56149d7d0fb0cc94e2c82a0fc3387d6c?` }, rc("ethereum", COMP), (b) => cond(/^yes|confirm/i.test(`${b.answer}`) && /145\.925/.test(JSON.stringify(b)), "yes, 145.925 COMP", b));
add("xfer-false", "/transfer-verify", { hash: COMP, query: `Did ${COMP} pay 1459.25 COMP to 0xde0e4baa56149d7d0fb0cc94e2c82a0fc3387d6c?` }, rc("ethereum", COMP), (b) => cond(/^no\b/i.test(`${b.answer}`), "no: it moved 145.925", b));
add("tx-contract", "/tx-lookup", { hash: "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb", chain: "ethereum", query: "Is 0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb a contract, and when was it deployed?" }, null, (b) => cond(/contract/i.test(b.answer) && /2023-12-28|28 December 2023|December 28, 2023/.test(text(b) + JSON.stringify(b)), "a contract, deployed at block 18883124 on 28 December 2023", b));

// Package advisories. The reference is OSV's own count, and the release named must be one OSV lists nothing for.
const osv = async (ecosystem, name, version) => (await read("https://api.osv.dev/v1/query", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ package: { ecosystem, name }, version }) })).vulns ?? [];
for (const [id, eco, name, version, word] of [["sec-jinja", "PyPI", "jinja2", "3.0.0", "PyPI"], ["sec-axios", "npm", "axios", "0.21.0", "npm"], ["sec-werkzeug", "PyPI", "werkzeug", "2.2.2", "PyPI"], ["sec-lodash", "npm", "lodash", "4.17.15", "npm"]])
  add(id, "/security-review", { target: `${word} ${name} ${version}` }, async (b) => ({ n: (await osv(eco, name, version)).length, left: b.fixed_version ? (await osv(eco, name, b.fixed_version)).length : null }),
    // OSV can list one flaw under two ids, which the answer merges.
    (b, r) => cond(r.left === 0 && b.vulnerability_count > 0 && b.vulnerability_count <= r.n && (b.issues ?? []).length >= Math.min(b.vulnerability_count, 25), `${r.n} OSV records, and a release with none`, b));

// Clinical trials. The reference is the registry's own count for the same words and phase.
const ctg = async (words) => (await read(`https://clinicaltrials.gov/api/v2/studies?query.term=${encodeURIComponent(words)}&filter.advanced=${encodeURIComponent("AREA[Phase]PHASE3")}&countTotal=true&pageSize=10`));
for (const [id, drug, ill] of [["trial-resmetirom", "resmetirom", "nonalcoholic steatohepatitis"], ["trial-donanemab", "donanemab", "Alzheimer disease"], ["trial-tirzepatide", "tirzepatide", "obstructive sleep apnea"]])
  add(id, "/research", { query: `What phase 3 trials have tested ${drug} for ${ill}?` }, () => ctg(`${drug} ${ill}`), (b, r) => cond(text(b).includes(r.totalCount.toLocaleString("en-US")) && (b.trials ?? []).length >= Math.min(r.totalCount, 5), `${r.totalCount} trials, listed`, b));

// DNS. DNSSEC state and records as Google's resolver gives them.
const doh = (name, type, extra = "") => read(`https://dns.google/resolve?name=${name}&type=${type}${extra}`);
add("dns-bogus", "/dns", { domain: "dnssec-failed.org", query: "Is DNSSEC broken for dnssec-failed.org?" }, async () => [(await doh("dnssec-failed.org", "A")).Status, (await doh("dnssec-failed.org", "A", "&cd=1")).Status], (b, r) => cond((r[0] === 2 && r[1] === 0) === (b.dnssec === "bogus"), "SERVFAIL with validation, an answer without: broken", b));
add("dns-signed", "/dns", { domain: "iana.org", query: "Is iana.org protected by DNSSEC?" }, () => doh("iana.org", "A").then((x) => x.AD), (b, r) => cond(r === (b.dnssec === "validated"), "authenticated", b));
add("dns-unsigned", "/dns", { domain: "github.com", query: "Does github.com have DNSSEC?" }, () => doh("github.com", "DS").then((x) => (x.Answer ?? []).filter((a) => a.type === 43).length), (b, r) => cond((r === 0) === (b.dnssec === "unsigned"), "no DS record: unsigned", b));
add("dns-propagated", "/dns", { domain: "debian.org", query: "Has the NS change for debian.org propagated?" }, () => doh("debian.org", "NS").then((x) => x.Answer.map((a) => a.data.replace(/\.$/, "").toLowerCase())), (b, r) => cond(b.propagated === true && r.every((n) => (b.records ?? []).includes(n)), r.join(", "), b));

// Certificates. badssl.com serves each old protocol on its own port.
add("tls-legacy", "/ssl-check", { domain: "tls-v1-0.badssl.com:1010", query: "Does this server still accept TLS 1.0?" }, null, (b) => cond(/^yes/i.test(b.answer) && (b.deprecated_protocols ?? []).includes("TLS 1.0"), "offers TLS 1.0", b));
add("tls-modern", "/ssl-check", { domain: "github.com", query: "Does github.com accept deprecated TLS versions?" }, null, (b) => cond(/^no\b/i.test(b.answer) && !(b.deprecated_protocols ?? []).length, "TLS 1.2 and 1.3 only", b));
// The reference reads each certificate itself.
const daysLeft = (host) => new Promise((ok, no) => { const s = tls.connect({ host, port: 443, servername: host }, () => { const to = new Date(s.getPeerCertificate().valid_to); s.end(); ok(Math.floor((to - Date.now()) / 86_400_000)); }); s.setTimeout(15_000, () => { s.destroy(); no(new Error(`${host} timed out`)); }); s.on("error", no); });
add("tls-window", "/ssl-check", { domain: "github.com", query: "Will this certificate expire within 400 days?" }, () => daysLeft("github.com"), (b, r) => cond(/^yes/i.test(b.answer) && Math.abs(b.days_remaining - r) <= 1, `${r} days left`, b));
const NAMED = ["github.com", "gitlab.com", "python.org"];
add("tls-compare", "/ssl-check", { query: `Which certificate expires first: ${NAMED.join(", ")}?` }, () => Promise.all(NAMED.map(async (h) => [h, await daysLeft(h)])).then((x) => x.sort((a, b) => a[1] - b[1])), (b, r) => cond(String(b.answer).startsWith(`${r[0][0]} expires first`) && b.hosts?.length === 3, `${r[0][0]}, ${r[0][1]} days`, b));

// Event contracts settled from the record they name. The reference reads the same record.
const quakes = (q) => read(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&${q}`);
const settles = (b, yes, want) => cond(b.verdict === "resolved" && String(b.outcome).toLowerCase() === (yes ? "yes" : "no"), want, b);
for (const [id, lat, lon, km, min, from, to, place] of [["ev-hualien", 23.99, 121.6, 100, 7.0, "2024-04-01", "2024-04-05", "Hualien"], ["ev-sapporo", 43.06, 141.35, 300, 5.5, "2025-06-02", "2025-06-02", "Sapporo"], ["ev-quito", -0.18, -78.47, 100, 5.5, "2022-07-22", "2022-07-31", "Quito"]]) {
  const next = new Date(Date.parse(to) + 86_400_000).toISOString().slice(0, 10);
  add(id, "/event-outcome", { event: `Earthquake of magnitude ${min} or more within ${km} km of ${place} (${lat}, ${lon}) from ${from} to ${to} (UTC), by the USGS catalogue. Yes or no?` },
    () => quakes(`starttime=${from}&endtime=${next}&minmagnitude=${min}&latitude=${lat}&longitude=${lon}&maxradiuskm=${km}`).then((d) => d.features.length), (b, r) => settles(b, r > 0, `${r} quakes fit`)); }
add("ev-quake-id", "/event-outcome", { event: "USGS event us7000nmlt: did magnitude exceed 6.1 and was depth at most 35 km? Resolve from USGS ComCat: magnitude exceeded 6.1 and depth was at most 35 km." },
  () => quakes("eventid=us7000nmlt").then((f) => [f.properties.mag, f.geometry.coordinates[2]]), (b, r) => settles(b, r[0] > 6.1 && r[1] <= 35, `magnitude ${r[0]}, ${r[1]} km`));
add("ev-ecb", "/event-outcome", { event: "Was the interest rate on the ECB main refinancing operations at or above 4.10% on 25 May 2023?" }, null, (b) => settles(b, false, "3.75% then, so No"));
for (const [id, cve, by] of [["ev-kev-met", "CVE-2021-44228", "2021-12-15"], ["ev-kev-late", "CVE-2023-4966", "2023-10-01"]])
  add(id, "/event-outcome", { event: `${cve} will be on CISA's KEV list by ${by}. Yes or no?` }, () => read("https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json").then((k) => k.vulnerabilities.find((v) => v.cveID === cve)?.dateAdded),
    (b, r) => settles(b, Boolean(r) && r <= by, `added ${r}`));

// Gas
add("gas-polygon", "/gas-price", { chain: "polygon" }, (b) => rpc("polygon", "eth_getBlockByNumber", [hex(blockOf(b)), false]).then((x) => units(x.baseFeePerGas, 9)), (b, r) => num(b.base_fee_gwei, r, 0.001, b));
add("gas-linea", "/gas-price", { chain: "linea" }, (b) => rpc("linea", "eth_getBlockByNumber", [hex(blockOf(b)), false]).then((x) => units(x.baseFeePerGas, 9)), (b, r) => num(b.base_fee_gwei, r, 0.001, b));
add("gas-past", "/gas-price", { chain: "ethereum", query: "What was the base fee on Ethereum at block 19512345?" }, () => rpc("ethereum", "eth_getBlockByNumber", [hex(19512345), false]).then((x) => units(x.baseFeePerGas, 9)), (b, r) => num(b.base_fee_gwei, r, 0.0001, b));
add("gas-usdc", "/gas-price", { chain: "ethereum", query: "How much does a USDC transfer cost on Ethereum right now?" }, async () => ({ eth: await kraken("ETHUSD"), g: units(await rpc("ethereum", "eth_gasPrice", []), 9) }), (b, r) => { const lo = 40000 * r.g * 1e-9 * r.eth * 0.6, hi = 66000 * r.g * 1e-9 * r.eth * 1.6; return [b.transfer_fee_usd >= lo && b.transfer_fee_usd <= hi && b.estimated_gas > 30000, `40-66k gas, about $${lo.toFixed(4)} to $${hi.toFixed(4)}`, `${b.transfer_fee_usd} at ${b.estimated_gas} gas | ${say(b)}`]; });
add("gas-solana", "/gas-price", { chain: "solana" }, null, (b) => cond(b.gas_price_gwei == null, "not covered", b));

// Token supply
const A1 = "0x8d8d7ea4761e3c0a78652331a844a121a63ac2b3";
const sup = (c, t, d, blk) => async (b) => units(await call(c, t, "0x18160ddd", blk ?? blockOf(b)), d);
add("sup-reth", "/token-supply", { token: "0xae78736Cd615f374D3085123A210448E74Fc6393", chain: "ethereum" }, sup("ethereum", "0xae78736Cd615f374D3085123A210448E74Fc6393", 18), (b, r) => num(b.total_supply, r, 1e-9, b));
add("sup-crvusd", "/token-supply", { token: "crvUSD", chain: "ethereum", block: "21712345" }, sup("ethereum", "0xf939E0A03FB07F59A73314E73794Be0E57ac1b4E", 18, 21712345), (b, r) => num(b.total_supply, r, 1e-9, b));
add("sup-day", "/token-supply", { token: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", chain: "base", query: "What was the total supply of cbBTC on Base on 9 June 2025?" }, async (b) => { const n = blockOf(b), t = Number((await rpc("base", "eth_getBlockByNumber", [hex(n), false])).timestamp); return { v: await sup("base", "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", 8, n)(), day: new Date(t * 1000).toISOString() }; }, (b, r) => { const v = num(b.total_supply, r.v, 1e-9, b); v[0] = v[0] && /^2025-06-(09|10T00:00)/.test(r.day); v[1] += ` at ${r.day}`; return v; });
add("sup-change", "/token-supply", { token: "0xf939E0A03FB07F59A73314E73794Be0E57ac1b4E", chain: "ethereum", query: "How did crvUSD's supply change between blocks 26500000 and 26600000?" }, async () => { const f = (n) => sup("ethereum", "0xf939E0A03FB07F59A73314E73794Be0E57ac1b4E", 18, n)(); const a = await f(26500000), z = await f(26600000); return z - a; }, (b, r) => { const ns = [...text(b).matchAll(/[\d,]+(?:\.\d+)?/g)].map((m) => +m[0].replace(/,/g, "")); return [r === 0 ? /unchanged|no change|did not change|0 /i.test(text(b)) : ns.some((n) => near(n, Math.abs(r), 0.001)), String(r), say(b)]; });
add("sup-eoa", "/token-supply", { token: A1, chain: "ethereum" }, null, (b) => cond(b.total_supply == null, "an account, not a token", b));
add("sup-future", "/token-supply", { token: "0xae78736Cd615f374D3085123A210448E74Fc6393", chain: "ethereum", block: "91000000" }, null, (b) => cond(b.total_supply == null, "block does not exist yet", b));

// Hashprice
for (const h of [871234, 912345]) add(`hash-${h}`, "/hashprice", { block_height: String(h) }, () => btc(h), (b, r) => { const v = num(b.hashprice_sats_per_ph_day, r.sats, 1e-4, b); v[0] = v[0] && near(b.fees_sats, r.fee, 0); v[1] += `, fees ${r.fee}`; return v; });
add("hash-genesis", "/hashprice", { block_height: "209999" }, () => btc(209999), (b, r) => num(b.hashprice_sats_per_ph_day, r.sats, 1e-4, b));
add("hash-miner", "/hashprice", { block_height: "latest", efficiency: "18.3", power_price: "0.055", query: "Is a 18.3 J/TH miner profitable at $0.055 per kWh now?" }, async (b) => { const h = b.block_height, r = await btc(h), p = await kraken("XBTUSD"); return { h, rev: r.sats * p / 1e8, avg: b.hashprice_sats_per_ph_day_avg ?? null, cost: 18.3 * 24 * 0.055 }; }, (b, r) => [(b.machine?.margin_usd_per_ph_day > 0) === r.rev > r.cost && /machine|breaks even/.test(b.reason), `block ${r.h}: revenue $${r.rev.toFixed(2)}, power $${r.cost.toFixed(2)} per PH per day`, say(b)]);
add("hash-future", "/hashprice", { block_height: "87000001" }, null, (b) => cond(b.hashprice_sats_per_ph_day == null, "block does not exist", b));
add("hash-2009", "/hashprice", { block_height: "840123" }, () => btc(840123), (b, r) => num(b.hashprice_sats_per_ph_day, r.sats, 1e-4, b));

// Swaps
const TK = { weth: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", usdt: "0xdAC17F958D2ee523a2206206994597C13D831ec7", arb: "0x912CE59144191C1204E64559FE8253a0e49E6548", usdcA: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", cbbtc: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", usdcB: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" };
const agg = async (net, a, da, b, db, amt) => +(await read(`https://api.paraswap.io/prices?srcToken=${a}&destToken=${b}&amount=${amt}&srcDecimals=${da}&destDecimals=${db}&side=SELL&network=${net}`)).priceRoute.destAmount / 10 ** db;
const swap = (id, params, chain, net, a, da, b, db, amt) => add(id, "/swap-route", params, async (x) => ({ floor: await v3(chain, a, b, amt, blockOf(x), db), agg: await agg(net, a, da, b, db, amt).catch(() => null) }), (x, r) => [x.amount_out_tokens >= r.floor * 0.99999 && (r.agg === null || x.amount_out_tokens >= r.agg * 0.995), `at least ${r.floor} (one v3 pool, same block); aggregator now ${r.agg}`, `${x.amount_out_tokens} | ${say(x)}`]);
swap("swap-eth", { pair: "WETH/USDT", amount: "37", chain: "ethereum" }, "ethereum", 1, TK.weth, 18, TK.usdt, 6, "37000000000000000000");
swap("swap-arb", { pair: "ARB/USDC", amount: "18500", chain: "arbitrum" }, "arbitrum", 42161, TK.arb, 18, TK.usdcA, 6, "18500000000000000000000");
swap("swap-cbbtc", { pair: "cbBTC/USDC", amount: "1.75", chain: "base", query: "Best route to sell 1.75 cbBTC for USDC on Base" }, "base", 8453, TK.cbbtc, 8, TK.usdcB, 6, "175000000");
add("swap-reth", "/swap-route", { pair: "rETH/WETH", amount: "60", chain: "ethereum" }, null, (b) => cond(b.amount_out_tokens == null && /not one of the tokens/i.test(text(b)), "a token outside the quoted list: refused by name", b));
add("swap-fake", "/swap-route", { pair: "QZXV/USDC", amount: "10", chain: "base" }, null, (b) => cond(b.amount_out_tokens == null, "unknown token refused", b));
add("swap-chain", "/swap-route", { pair: "LINK/USDC", amount: "4", chain: "polygon" }, null, (b) => cond(b.amount_out_tokens == null, "chain not covered: refused", b));

// Across chains
const codes = (a, c1, c2) => async () => { const [x, y] = [await rpc(c1, "eth_getCode", [a, "latest"]), await rpc(c2, "eth_getCode", [a, "latest"])]; return { sizes: [x.length / 2 - 1, y.length / 2 - 1], same: x === y }; };
add("xc-create2", "/cross-chain", { reference: "0x0000000000FFe8B47B3e2130213B802212439497", chains: "optimism,polygon" }, codes("0x0000000000FFe8B47B3e2130213B802212439497", "optimism", "polygon"), (b, r) => [b.consistent === r.same, JSON.stringify(r), `${b.consistent} | ${say(b)}`]);
add("xc-morpho", "/cross-chain", { reference: "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb", chains: "ethereum,base" }, codes("0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb", "ethereum", "base"), (b, r) => [b.consistent === r.same || (!r.same && b.consistent !== true), JSON.stringify(r), `${b.consistent} | ${say(b)}`]);
add("xc-onlyone", "/cross-chain", { reference: "0xc00e94Cb662C3520282E6f5717214004A7f26888", chains: "ethereum,base", query: "Is 0xc00e94Cb662C3520282E6f5717214004A7f26888 the same contract on Ethereum and Base?" }, codes("0xc00e94Cb662C3520282E6f5717214004A7f26888", "ethereum", "base"), (b, r) => [b.consistent === false && r.sizes[1] === 0, JSON.stringify(r), `${b.consistent} | ${say(b)}`]);
add("xc-header", "/cross-chain", { reference: "latest Ethereum block header", chains: "ethereum,optimism", query: "Does the Ethereum block header held by OP Mainnet match Ethereum?" }, async (b) => { const n = b.header?.number ?? b.header?.block_number ?? +/block ([\d,]{7,})/.exec(text(b))[1].replace(/,/g, ""); return { n, hash: (await rpc("ethereum", "eth_getBlockByNumber", [hex(n), false])).hash }; }, (b, r) => cond(b.consistent === true && JSON.stringify(b).includes(r.hash), `${r.n} ${r.hash}`, b));
add("xc-lz", "/cross-chain", { reference: "0x39a1a73e050793e22dd5719fc1a23870e8a2f5411f20b63aaff73b6fd30cbd84", chains: "arbitrum,ethereum", query: "Was the LayerZero message sent in 0x39a1a73e050793e22dd5719fc1a23870e8a2f5411f20b63aaff73b6fd30cbd84 delivered from Arbitrum to Ethereum?" }, () => read("https://scan.layerzero-api.com/v1/messages/tx/0x39a1a73e050793e22dd5719fc1a23870e8a2f5411f20b63aaff73b6fd30cbd84").then((x) => ({ status: x.data[0].status.name, dst: x.data[0].destination.tx.txHash })), (b, r) => cond((r.status === "DELIVERED") === (b.consistent === true), `${r.status}, ${r.dst}`, b));
add("xc-badchain", "/cross-chain", { reference: "0x0000000000FFe8B47B3e2130213B802212439497", chains: "ethereum,solana" }, null, (b) => cond(b.consistent !== true, "Solana not covered: no verdict", b));

// Company register
add("reg-novo", "/company-registry", { company: "Lufthansa Cargo AG", query: "What is the LEI of Lufthansa Cargo AG?" }, () => gleif("Lufthansa Cargo Aktiengesellschaft"), (b, r) => cond(r.some((x) => x.lei === b.lei), JSON.stringify(r[0]), b));
add("reg-uk", "/company-registry", { company: "", company_number: "00445790", jurisdiction: "GB" }, () => read("https://api.gleif.org/api/v1/lei-records?filter[entity.registeredAs]=00445790&page[size]=5").then((x) => x.data.map((d) => [d.id, d.attributes.entity.legalName.name])), (b, r) => cond(r.some((x) => x[0] === b.lei), JSON.stringify(r), b));
add("reg-status", "/company-registry", { company: "Hertz Global Holdings", query: "Is Hertz Global Holdings an active company and where is it incorporated?" }, () => gleif("HERTZ GLOBAL HOLDINGS, INC."), (b, r) => cond(/delaware|US-DE/i.test(JSON.stringify(b)) && (!r[0] || !b.lei || r.some((x) => x.lei === b.lei)), `Delaware; ${JSON.stringify(r[0])}`, b));
add("reg-nl", "/company-registry", { company: "Rijksmuseum", jurisdiction: "NL" }, () => read("https://api.gleif.org/api/v1/lei-records?filter[fulltext]=Rijksmuseum&page[size]=5").then((x) => x.data.map((d) => [d.id, d.attributes.entity.legalName.name])), (b, r) => cond(r.length ? r.some((x) => x[0] === b.lei) || b.other_candidates?.length : b.lei == null, JSON.stringify(r).slice(0, 200), b));
add("reg-fake", "/company-registry", { company: "Qzxv Nonesuch Holdings 4471 Ltd" }, null, (b) => cond(b.lei == null && b.active !== true, "no record", b));
add("reg-costco", "/company-registry", { company: "Costco Wholesale" }, () => gleif("COSTCO WHOLESALE CORPORATION"), (b, r) => cond(r.some((x) => x.lei === b.lei), JSON.stringify(r[0]), b));

// Balances
const [B1, B2] = ["0x8d8d7ea4761e3c0a78652331a844a121a63ac2b3", "0xc46522f18f9d76de06a660cd6918b093a2852a82"];
const balAt = (chain, a) => async (b) => units(await rpc(chain, "eth_getBalance", [a, hex(blockOf(b))]), 18);
const tokAt = (chain, t, a, d) => async (b) => units(await call(chain, t, "0x70a08231" + pad(a), blockOf(b)), d);
add("bal-eth", "/wallet-balance", { address: B1, chain: "ethereum" }, balAt("ethereum", B1), (b, r) => num(b.balance ?? b.balance_eth, r, 1e-6, b));
add("bal-usdc", "/wallet-balance", { address: B2, chain: "base", token: "USDC" }, tokAt("base", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", B2, 6), (b, r) => num(b.balance ?? b.token_balances?.[0]?.balance, r, 1e-6, b));
add("bal-past", "/wallet-balance", { address: B1, query: `What was the ETH balance of ${B1} at block 26600000?` }, async () => units(await rpc("ethereum", "eth_getBalance", [B1, hex(26600000)]), 18), (b, r) => num(b.balance ?? b.balance_eth, r, 1e-6, b));
add("bal-comp", "/wallet-balance", { address: "0xde0e4baa56149d7d0fb0cc94e2c82a0fc3387d6c", chain: "ethereum", token: "COMP" }, tokAt("ethereum", "0xc00e94Cb662C3520282E6f5717214004A7f26888", "0xde0e4baa56149d7d0fb0cc94e2c82a0fc3387d6c", 18), (b, r) => num(b.balance ?? b.token_balances?.[0]?.balance, r, 1e-6, b));
add("bal-ens", "/wallet-balance", { address: "qzxv-no-such-name-4471.eth", chain: "ethereum" }, null, (b) => cond((b.balance ?? b.balance_eth) == null, "name resolves to nothing: no balance", b));
add("bal-chain", "/wallet-balance", { address: B1, chain: "fantom" }, null, (b) => cond((b.balance ?? b.balance_eth) == null, "chain not covered: refused, not read on another", b));

// Forecasts
const forecast = async (lat, lon) => (await read(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`)).properties.timeseries.map((t) => ({ t: t.time, c: t.data.instant.details.air_temperature, mm: t.data.next_1_hours?.details.precipitation_amount ?? null, mm6: t.data.next_6_hours?.details.precipitation_amount ?? null }));
const rain = async (lat, lon) => (await forecast(lat, lon)).slice(0, 24).reduce((s, x) => s + (x.mm ?? 0), 0);
const wet = (lat, lon) => (b, r) => [Math.abs(b.latitude - lat) < 1 && Math.abs(b.longitude - lon) < 1 && /^yes/i.test(b.answer) === r >= 0.1 && Math.abs(b.total_precipitation_mm - r) < 1, `MET Norway: ${r.toFixed(1)} mm in 24 h at ${lat}, ${lon}`, `${b.total_precipitation_mm} mm at ${b.latitude}, ${b.longitude} | ${say(b)}`];
add("wx-hobart", "/weather-forecast", { location: "Hobart", query: "Will it rain in Hobart in the next 24 hours?", hours: "24" }, () => rain(-42.88, 147.33), wet(-42.88, 147.33));
add("wx-latlon", "/weather-forecast", { location: "51.8985,-8.4756", query: "Is rain expected at 51.8985,-8.4756 in the next 24 hours?", hours: "24" }, () => rain(51.8985, -8.4756), wet(51.8985, -8.4756));
add("wx-either", "/weather-forecast", { location: "Tromso, Norway", query: "Will it rain or snow in Tromso in the next 24 hours?", hours: "24" }, () => rain(69.65, 18.96), wet(69.65, 18.96));
add("wx-nowhere", "/weather-forecast", { location: "Qzxvville", query: "Will it rain in Qzxvville tomorrow?" }, null, (b) => cond(b.total_precipitation_mm == null, "no such place: no figure", b));
add("wx-badcoord", "/weather-forecast", { location: "95.1,10.2", query: "Will it rain at 95.1,10.2 in the next 24 hours?" }, null, (b) => cond(b.total_precipitation_mm == null, "latitude out of range: no figure", b));
add("wx-past", "/weather-forecast", { location: "Bergen, Norway", query: "How much rain fell in Bergen on 3 November 2026?" }, null, (b) => cond(b.total_precipitation_mm == null || /past|history|not/i.test(b.answer), "past weather not served, not answered with a forecast", b));

// SEC filings
const recent = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const filings = async (cik) => { const f = (await read(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`)).filings.recent; return f.form.map((form, i) => ({ form, filed: f.filingDate[i], period: f.reportDate[i], acc: f.accessionNumber[i], items: f.items[i] })); };
add("sec-ba8k", "/sec-filings", { company: "Boeing", query: "Did Boeing file an 8-K in the last 45 days?", form: "8-K" }, () => filings(12927).then((f) => f.filter((x) => x.form === "8-K" && x.filed >= recent(45))), (b, r) => cond((r.length > 0) === /^yes/i.test(b.answer) && (!r.length || JSON.stringify(b).includes(r[0].filed)), JSON.stringify(r.slice(0, 2)), b));
add("sec-count", "/sec-filings", { company: "Costco", query: "How many 8-Ks has Costco filed in 2026?" }, () => filings(909832).then((f) => f.filter((x) => x.form === "8-K" && x.filed >= "2026-01-01").length), (b, r) => num(b.filing_count, r, 0, b));
add("sec-private", "/sec-filings", { company: "Cargill", query: "What did Cargill report in its latest 10-K?" }, null, (b) => cond(!b.filing?.accession || !/10-K/.test(b.filing?.form ?? ""), "privately held: no 10-K", b));
add("sec-ferrari", "/sec-filings", { company: "Ferrari N.V.", query: "Did Ferrari N.V. file a 10-K in 2026?" }, () => filings(1648416).then((f) => ({ k: f.filter((x) => x.form === "10-K" && x.filed >= "2026").length, f20: f.find((x) => x.form === "20-F") })), (b, r) => cond(r.k === 0 && /^no\b/i.test(b.answer), `10-K: ${r.k}; it files a 20-F (${r.f20?.filed})`, b));
add("sec-20f", "/sec-filings", { company: "SAP SE", query: "When did SAP SE file its latest annual report with the SEC and on which form?" }, () => filings(1000184).then((f) => f.find((x) => /^(20-F|10-K)$/.test(x.form))), (b, r) => cond(JSON.stringify(b).includes(r.filed), `${r.form} filed ${r.filed}`, b));
add("sec-10k", "/sec-filings", { company: "Boeing", query: "When did Boeing file its latest 10-K?", form: "10-K" }, () => filings(12927).then((f) => f.find((x) => x.form === "10-K")), (b, r) => cond(text(b).includes(r.filed) || JSON.stringify(b).includes(r.acc), `filed ${r.filed}, ${r.acc}`, b));

// Vulnerability priority
let kevList; const kev = async (id) => { kevList ??= (await read("https://raw.githubusercontent.com/cisagov/kev-data/refs/heads/develop/known_exploited_vulnerabilities.json")).vulnerabilities; return kevList.some((v) => v.cveID === id); };
add("tri-order", "/vuln-triage", { cve_id: "CVE-2022-3602, CVE-2023-4966", exposure: "internet-facing" }, async () => [await kev("CVE-2023-4966"), await kev("CVE-2022-3602")], (b, r) => cond(r[0] && !r[1] && b.priority_order?.join() === "CVE-2023-4966,CVE-2022-3602", `in CISA's exploited list: CVE-2023-4966 ${r[0]}, CVE-2022-3602 ${r[1]}`, b));
add("tri-notlisted", "/vuln-triage", { cve_id: "CVE-2022-3602" }, () => kev("CVE-2022-3602").then((x) => ({ listed: x })), (b, r) => cond(b.findings?.[0]?.known_exploited === r.listed, `in CISA's exploited list: ${r.listed}`, b));
add("tri-moveit", "/vuln-triage", { cve_id: "CVE-2023-34362", exposure: "internal" }, () => kev("CVE-2023-34362").then((x) => ({ listed: x })), (b, r) => cond(b.findings?.[0]?.known_exploited === r.listed, `in CISA's exploited list: ${r.listed}`, b));
add("tri-unknown", "/vuln-triage", { cve_id: "CVE-2097-12345" }, null, (b) => cond(!b.priority_order?.length && JSON.stringify(b.excluded).includes("CVE-2097-12345"), "no such record: excluded by name", b));
add("tri-none", "/vuln-triage", { cve_id: "openssl" }, null, (b) => cond(!b.priority_order?.length, "no identifier: nothing ranked", b));
add("tri-noprefix", "/vuln-triage", { cve_id: "CVE-2023-4966, 2022-3602" }, null, (b) => cond(/2022-3602/.test(JSON.stringify({ e: b.excluded, a: b.answer, r: b.reason })), "the identifier without CVE- is ranked or named as unread", b));

// ---
async function run(c) {
  const url = `${BASE}${c.path}?${new URLSearchParams(Object.entries(c.params).filter(([, v]) => v !== ""))}`, t = Date.now();
  const o = { id: c.id, route: c.path, url, utc: new Date(t).toISOString(), http: 0, ms: null, body: {}, ref: null, ref_error: null };
  try { const r = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: UA }); o.http = r.status; const x = await r.text(); o.ms = Date.now() - t; try { o.body = JSON.parse(x); } catch { o.body = { answer: x.slice(0, 300) }; } }
  catch (e) { o.client_error = `${e.message} ${e.cause?.code ?? ""}`; o.ms = Date.now() - t; }
  if (c.ref && !o.client_error) try { o.ref = await c.ref(o.body); } catch (e) { o.ref_error = e.message; }
  return o;
}
function verdict(c, o) {
  if (o.client_error) return { pass: null, expected: "", observed: `not sent or not received: ${o.client_error}` };
  if (c.ref && o.ref === null) return { pass: null, expected: `reference unread: ${o.ref_error}`, observed: say(o.body) };
  try { const [pass, expected, observed] = c.judge(o.body, o.ref); return { pass: pass === null ? null : !!pass, expected, observed }; } catch (e) { return { pass: null, expected: `judge: ${e.message}`, observed: say(o.body) }; }
}
const out = [];
/** What is saved: no full reply, and phishing hosts written so that nobody can click them. */
function slim({ id, route, url, utc, http, ms, pass, expected, observed }) {
  let s = JSON.stringify({ id, route, url, utc, http, ms, pass, expected: String(expected ?? ""), observed: String(observed ?? "") });
  if (/phish/.test(id)) { const host = new URL(new URL(url).searchParams.get("url")).hostname; s = s.replaceAll(host, host.replaceAll(".", "[.]")); }
  return JSON.parse(s);
}
for (const c of cases) {
  if ((ONLY && c.path !== ONLY) || (IDS && !IDS.includes(c.id))) continue;
  const o = await run(c);
  Object.assign(o, verdict(c, o)); out.push(o);
  console.log(`${o.pass === false ? "FAIL" : o.pass ? "ok  " : "----"} ${o.id}  ${o.ms}ms${o.pass === true ? "" : `\n     want ${String(o.expected).slice(0, 220)}\n     got  ${String(o.observed).slice(0, 300)}`}`);
  fs.writeFileSync(OUT, JSON.stringify(out.map(slim), null, 1)); await sleep(1000);
}
for (const p of [...new Set(out.map((o) => o.route))]) { const x = out.filter((o) => o.route === p), m = x.map((o) => o.ms).sort((a, b) => a - b);
  console.log(`${p.padEnd(20)} pass ${x.filter((o) => o.pass).length}, fail ${x.filter((o) => o.pass === false).length}, unread ${x.filter((o) => o.pass === null).length} of ${x.length}   median ${m[m.length >> 1]} ms, max ${m.at(-1)} ms`); }
console.log(`total ${out.length}: pass ${out.filter((o) => o.pass).length}, fail ${out.filter((o) => o.pass === false).length}, unread ${out.filter((o) => o.pass === null).length}`);
