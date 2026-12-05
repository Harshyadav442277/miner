// node qualEval.js <replica miner dir> <out.json> : recall on perturbed listed names, false positives on innocent names
const path = require("path");
const fs = require("fs");
const root = process.argv[2];
const { screenSanctions } = require(path.join(root, "dist-test/src/sanctions.js"));
const { sanctionsLists } = require(path.join(root, "dist-test/src/sanctions-lists.js"));

let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const letters = (s) => s.replace(/[^A-Za-z]/g, "");

function perturb(p) {
  const out = [];
  const name = p.name;
  const flat = name.replace(/\s+/g, " ").trim();
  out.push(["exact", flat]);
  out.push(["lower_nopunct", flat.toLowerCase().replace(/[^a-z0-9 ]/g, "")]);
  if (p.type === "individual" && flat.includes(",")) {
    const [last, rest] = flat.split(",").map((x) => x.trim());
    if (rest) out.push(["first_last", `${rest} ${last}`]);
  }
  if (p.aliases.length) out.push(["alias", pick(p.aliases)]);
  const toks = flat.split(" ");
  const long = toks.filter((t) => letters(t).length >= 6);
  if (long.length) {
    const t = pick(long);
    const i = 1 + Math.floor(rnd() * (t.length - 3));
    const typo = t.slice(0, i) + t[i + 1] + t[i] + t.slice(i + 2);
    out.push(["typo_swap", toks.map((x) => (x === t ? typo : x)).join(" ")]);
  }
  if (toks.length >= 4) {
    const k = 1 + Math.floor(rnd() * (toks.length - 2));
    out.push(["drop_middle", toks.filter((_, i) => i !== k).join(" ")]);
  }
  return out;
}

const NEG = [
  "Microsoft Corporation", "Apple Inc.", "Amazon.com, Inc.", "Alphabet Inc.", "Tesla, Inc.", "Nvidia Corporation", "Berkshire Hathaway", "Johnson & Johnson",
  "Procter & Gamble", "Walmart Inc.", "Coca-Cola Company", "PepsiCo", "Nestle S.A.", "Toyota Motor Corporation", "Samsung Electronics", "Siemens AG", "Unilever PLC",
  "HSBC Holdings", "Barclays PLC", "Goldman Sachs", "JPMorgan Chase", "Deutsche Bank", "Maersk", "A.P. Moller-Maersk A/S", "Shell plc", "BP p.l.c.", "Boeing Company",
  "Airbus SE", "Spotify AB", "Zoom Video Communications", "Kestrel Pixel Labs", "Acme Widgets LLC", "Pacific Rim Trading Co", "Nordic Seafood AB", "Grupo Aval",
  "John Smith", "Maria Garcia", "Wei Zhang", "Ahmed Mohamed", "Mohammed Ali", "Sarah Johnson", "David Cohen", "Anna Kowalski", "Carlos Rodriguez", "Priya Sharma",
  "Hiroshi Tanaka", "Fatima Khan", "Olga Ivanova", "Ivan Petrov", "Jean Dupont", "Luca Rossi", "Emma Wilson", "Michael Brown", "Elena Popescu", "Chen Li",
  "Taylor Swift", "Elon Musk", "Satya Nadella", "Tim Cook", "Jensen Huang", "Warren Buffett", "Angela Merkel", "Barack Obama", "Narendra Modi", "Emmanuel Macron",
  "Kraken (Payward, Inc.)", "Coinbase Global, Inc.", "Uniswap Labs", "Chainalysis Inc", "Circle Internet Financial", "Ledger SAS", "Blockchain.com", "OpenAI",
  "Anthropic PBC", "Stripe, Inc.", "Wise Payments Limited", "Revolut Ltd", "Monzo Bank", "Santander UK", "Lloyds Banking Group", "Mizuho Financial Group",
  "Univ of Oxford", "Harvard University", "Red Cross International", "Doctors Without Borders", "Greenpeace", "Oxfam",
];

(async () => {
  const lists = await sanctionsLists();
  const parties = lists.parties;
  console.log("parties", parties.length, "by list", JSON.stringify(parties.reduce((a, p) => ((a[p.list] = (a[p.list] || 0) + 1), a), {})));
  const sample = [];
  for (let i = 0; i < 220; i++) sample.push(parties[Math.floor(rnd() * parties.length)]);
  const rec = {};
  const misses = [];
  for (const p of sample) {
    for (const [kind, q] of perturb(p)) {
      if (!letters(q).length) continue;
      let r;
      try { r = await screenSanctions("", q); } catch (e) { r = { verdict: "THROW:" + e.message }; }
      const hit = r.verdict === "match" || r.verdict === "possible_match";
      const s = (rec[kind] = rec[kind] || { n: 0, match: 0, possible: 0, clear: 0, other: 0 });
      s.n++;
      if (r.verdict === "match") s.match++; else if (r.verdict === "possible_match") s.possible++; else if (r.verdict === "no_match") s.clear++; else s.other++;
      if (!hit) misses.push({ kind, q, list: p.list, type: p.type, listed: p.name, verdict: r.verdict, err: r.error });
    }
  }
  const neg = { match: [], possible: [], clear: 0, other: [] };
  for (const q of NEG) {
    const r = await screenSanctions("", q);
    if (r.verdict === "match") neg.match.push([q, r.closest?.name, r.closest?.score]);
    else if (r.verdict === "possible_match") neg.possible.push([q, r.closest?.name, r.closest?.score]);
    else if (r.verdict === "no_match") neg.clear++;
    else neg.other.push([q, r.verdict, r.error]);
  }
  fs.writeFileSync(process.argv[3], JSON.stringify({ rec, misses, neg }, null, 1));
  console.log("RECALL by perturbation (n, match, possible, clear, other):");
  for (const [k, s] of Object.entries(rec)) console.log(" ", k.padEnd(14), s.n, s.match, s.possible, s.clear, s.other, "hit%", (((s.match + s.possible) / s.n) * 100).toFixed(1));
  console.log("NEGATIVES n", NEG.length, "clear", neg.clear, "possible", neg.possible.length, "match", neg.match.length, "other", neg.other.length);
  console.log("  FALSE 'match':", JSON.stringify(neg.match));
  console.log("  possible:", JSON.stringify(neg.possible.map((x) => `${x[0]} -> ${x[1]} (${x[2]})`)));
  console.log("  other:", JSON.stringify(neg.other));
})();
