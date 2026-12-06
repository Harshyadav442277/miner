// node run.js <replica miner dir> <index.json> <cases.json> <out.json> [DEV|HELDOUT|ALL]
// Runs every case through the same route function production uses (MISSION_ROUTES["/sanctions-screen"]) against a saved
// index file (the index fetch is answered locally; nothing else touches the network), then grades against the cases' expectations.
const fs = require("fs");
const path = require("path");
const [root, indexFile, casesFile, outFile, which = "ALL"] = process.argv.slice(2);
process.env.SANCTIONS_INDEX_URL = "http://index.local/sanctions-index.json";
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (String(url) === process.env.SANCTIONS_INDEX_URL) return new Response(fs.readFileSync(indexFile), { status: 200, headers: { "content-type": "application/json" } });
  return realFetch(url, opts);
};
const { MISSION_ROUTES } = require(path.join(root, "dist-test/src/mission-routes.js"));
const route = MISSION_ROUTES["/sanctions-screen"];
const cases = JSON.parse(fs.readFileSync(casesFile, "utf8")).cases.filter((c) => which === "ALL" || c.split === which);

function build(input) {
  if (input.gen) {
    const v = input.gen.unit.repeat(input.gen.n);
    return { q: "", params: { [input.gen.field]: v } };
  }
  return { q: input.query ?? "", params: input.name !== undefined ? { name: input.name } : {} };
}

function grade(c, r) {
  const v = r.verdict;
  if (c.good.includes(v)) return "ok";
  if (c.allow.includes(v)) return "weak";
  if (v === "match" || (v === "possible_match" && c.allow.every((x) => x === "no_match"))) return "overconfident";
  return "wrong";
}

(async () => {
  const rows = [];
  for (const c of cases) {
    const { q, params } = build(c.input);
    const t0 = Date.now();
    let r, err = null;
    try { r = await route.run(q, (...names) => { for (const n of names) if (params[n]) return params[n]; return ""; }); }
    catch (e) { err = String(e && e.stack || e).slice(0, 300); r = { verdict: "THROW" }; }
    const ms = Date.now() - t0;
    let g = err ? "wrong" : grade(c, r);
    const closest = r.closest || (r.matches && r.matches[0]) || null;
    let listNote = null;
    if (c.lists && (r.verdict === "match" || r.verdict === "possible_match")) {
      const got = new Set((r.matches || []).map((m) => m.list));
      if (!c.lists.some((l) => got.has(l))) { listNote = `expected one of ${JSON.stringify(c.lists)}, got ${JSON.stringify([...got])}`; if (g === "ok") g = "weak"; }
    }
    if (c.maxMs && ms > c.maxMs) { g = "wrong"; listNote = `took ${ms} ms`; }
    rows.push({
      id: c.id, cat: c.cat, split: c.split, grade: c.grade, input: c.input.gen ? "(generated)" : (c.input.name ?? c.input.query).slice(0, 90),
      expect: c.good, allow: c.allow, verdict: r.verdict, confidence: r.confidence, subject_type: r.subject_type ?? null, error: r.error ?? null,
      score: closest ? closest.score : null, closest: closest ? `${closest.list} ${closest.id} ${closest.name}`.slice(0, 120) : null,
      lists_checked: (r.lists_checked || []).length, lists_not_checked: r.lists_not_checked || [], ms, result: g, note: listNote, throw: err,
      reason: String(r.reason || "").slice(0, 260),
    });
  }
  // per-category summary
  const cats = {};
  for (const x of rows) {
    const s = (cats[x.cat] ||= { n: 0, ok: 0, weak: 0, overconfident: 0, wrong: 0, hit_cases: 0, hits: 0, clear_cases: 0, clears: 0, false_match: 0, false_possible: 0 });
    s.n++; s[x.result]++;
    const wantsHit = x.expect.every((e) => e === "match" || e === "possible_match");
    const wantsClear = x.allow.length === 1 && x.allow[0] === "no_match";
    if (wantsHit) { s.hit_cases++; if (x.verdict === "match" || x.verdict === "possible_match") s.hits++; }
    if (wantsClear) { s.clear_cases++; if (x.verdict === "no_match") s.clears++; if (x.verdict === "match") s.false_match++; if (x.verdict === "possible_match") s.false_possible++; }
  }
  const total = rows.reduce((a, x) => ((a[x.result] = (a[x.result] || 0) + 1), a), {});
  fs.writeFileSync(outFile, JSON.stringify({ ran_at: new Date().toISOString(), index: path.basename(indexFile), which, total, cats, rows }, null, 1));
  console.log("TOTAL", JSON.stringify(total), "of", rows.length);
  for (const [k, s] of Object.entries(cats)) {
    const rec = s.hit_cases ? `recall ${s.hits}/${s.hit_cases}` : "";
    const pre = s.clear_cases ? `clear ${s.clears}/${s.clear_cases} (false match ${s.false_match}, false possible ${s.false_possible})` : "";
    console.log(k.padEnd(11), `n=${s.n} ok=${s.ok} weak=${s.weak} overconf=${s.overconfident} wrong=${s.wrong}`.padEnd(46), rec, pre);
  }
  for (const x of rows.filter((x) => x.result === "overconfident" || x.result === "wrong")) console.log(`${x.result.toUpperCase().padEnd(13)} ${x.id.padEnd(10)} ${JSON.stringify(x.input).slice(0, 60).padEnd(60)} -> ${x.verdict}${x.score != null ? " " + x.score : ""} ${x.error || ""} ${x.note || ""}`);
})();
