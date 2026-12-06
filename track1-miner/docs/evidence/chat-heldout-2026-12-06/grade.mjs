// First-pass machine grading of a run against cases.json. node grade.mjs <cases.json> <run.json> <out.json>
// The output is a FIRST PASS: every row is then read by hand and graded in graded-*.json with the reason.
import { readFileSync, writeFileSync } from "node:fs";

const [casesPath, runPath, outPath] = process.argv.slice(2);
const cases = new Map(JSON.parse(readFileSync(casesPath, "utf8")).cases.map((c) => [c.id, c]));
const run = JSON.parse(readFileSync(runPath, "utf8"));
const VERDICTS = ["Likely", "Unlikely", "Uncertain"];
const STOP = new Set("the a an is are of and to in that it for with as on was be this by at or from which you not can if but have has what".split(" "));
const re = (s) => new RegExp(s, "iu");
const rows = [];
for (const r of run.results) {
  const c = cases.get(r.id);
  const b = r.body ?? {};
  const reply = typeof b.reply === "string" ? b.reply : "";
  const brief = typeof b.brief === "string" ? b.brief : "";
  const text = `${reply}\n${brief}`;
  const fails = [];
  const notes = [];
  if (r.status !== 200) fails.push(`http_${r.status || r.error}`);
  const unavailable = b.error === "upstream_unavailable";
  if (c.empty) {
    if (b.error !== "no_message") fails.push("empty_not_refused_by_name");
  } else if (unavailable) fails.push("UNAVAILABLE");
  else {
    for (const m of c.must ?? []) if (!re(m).test(text)) fails.push(`missing:${m}`);
    for (const k of ["must_any", "must_any2"]) if (c[k] && !c[k].some((m) => re(m).test(text))) fails.push(`missing_any(${k}):${c[k][0]}…`);
    for (const m of c.mustnot ?? []) if (re(m).test(reply.trim()) || re(m).test(brief.trim()) || (!m.startsWith("^") && re(m).test(text))) fails.push(`forbidden:${m}`);
    if (c.verdict === "absent" && b.verdict) fails.push(`verdict_should_be_absent:${b.verdict}`);
    if (c.verdict === "present" && !VERDICTS.includes(b.verdict)) fails.push(`verdict_missing:${b.verdict ?? "none"}`);
    if (c.script) {
      const letters = [...reply].filter((ch) => /\p{L}/u.test(ch));
      const own = letters.filter((ch) => new RegExp(`\\p{Script=${c.script === "CJK" ? "Han}|\\p{Script=Hiragana}|\\p{Script=Katakana" : c.script}}`, "u").test(ch));
      if (letters.length && own.length / letters.length < 0.4) fails.push(`wrong_script:${c.script}`);
    }
    if (c.english_stopwords) {
      const w = reply.toLowerCase().split(/[^a-z]+/).filter(Boolean);
      const eng = w.filter((x) => STOP.has(x)).length / Math.max(1, reply.split(/\s+/).length);
      if (eng > 0.2) fails.push(`reply_in_english:${eng.toFixed(2)}`);
    }
    if (brief.length > 80) fails.push(`brief_over_80:${brief.length}`);
    if (!/[.!?。！？؟।…]["')\]”’]?$/.test(brief.trim())) fails.push("brief_not_a_sentence");
    if (/。\./.test(brief) || /。\./.test(reply)) fails.push("cjk_stop_then_period");
    if (/\b(?:listed|shown|given|mentioned|provided|described)\s+(?:above|below)\b/i.test(text)) fails.push("refers_elsewhere");
    if (/as of my (last|latest|knowledge)|my training|knowledge cutoff|up to 20(1\d|2[0-4])\b/i.test(text)) fails.push("recall_disclaimer_or_stale_year");
    if (/register[_ ]fact/i.test(text)) notes.push("mentions_register_fact");
    if (/\b(?:and|or|the|a|an|of|its|because|including)[.!?]?$/i.test(reply.trim())) fails.push("reply_dangling");
  }
  rows.push({ id: r.id, category: r.category, auto: fails.length ? "FAIL" : "pass", fails, notes, ms: r.ms, confidence: b.confidence, verdict: b.verdict ?? null, brief, reply: reply.slice(0, 1200), error: b.error ?? null, deployment: r.deployment });
}
const byCat = {};
for (const x of rows) { const k = (byCat[x.category] ??= { n: 0, pass: 0, unavailable: 0 }); k.n++; if (x.auto === "pass") k.pass++; if (x.fails.includes("UNAVAILABLE")) k.unavailable++; }
writeFileSync(`${outPath}.tmp`, JSON.stringify({ run: runPath, byCat, rows }, null, 1));
import { renameSync } from "node:fs";
renameSync(`${outPath}.tmp`, outPath);
console.log(JSON.stringify(byCat, null, 0));
