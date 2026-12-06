// For each held-out case, report whether its query (or its distinguishing entity) already appears in a tracked file other than the cases file.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const wt = "C:/Users/hyada/OneDrive/Documents/Work-Related/Hackathons/Telegraph/.claude/worktrees/agent-ae040e508894becf1";
const cases = JSON.parse(execFileSync(process.execPath, [`${wt}/track1-miner/tools/heldout-quality.mjs`], { env: { ...process.env, HELDOUT_LIST: "1" }, encoding: "utf8", maxBuffer: 1 << 26 }));
const files = execFileSync("git", ["-C", wt, "ls-files"], { encoding: "utf8" }).split("\n").filter((f) => /\.(ts|mjs|js|json|md|py)$/.test(f) && !f.includes("heldout-quality") && !f.includes("package-lock") && !f.includes("routed-livecert") && !f.includes("places-data"));
const texts = files.map((f) => { try { return [f, readFileSync(`${wt}/${f}`, "utf8")]; } catch { return [f, ""]; } });
let hits = 0;
for (const c of cases) {
  const q = c.params.query ?? c.params.code ?? "";
  if (q.length < 6 || q.length > 400) continue;
  const found = texts.filter(([, t]) => t.includes(q)).map(([f]) => f);
  // distinguishing token: a CVE id, 0x hash/address, or domain in the query
  const tok = (q.match(/CVE-\d{4}-\d+|0x[0-9a-fA-F]{40,64}|[a-z0-9-]+\.(?:badssl\.com|info|xyz|com|org)/g) ?? []).filter((t) => !["example.com", "github.com", "gmail.com", "example.org"].includes(t));
  const tokFound = tok.flatMap((t) => texts.filter(([f, x]) => x.includes(t) && !f.includes("docs/evidence")).map(([f]) => `${t}@${f}`));
  if (found.length || tokFound.length) { hits++; console.log(c.id, c.route, JSON.stringify(q).slice(0, 70), "EXACT:", found.slice(0, 3).join(","), "TOKEN:", tokFound.slice(0, 3).join(",")); }
}
console.log("cases", cases.length, "with overlap", hits);
const dev = [];
for (const c of cases) {
  const q = c.params.query ?? c.params.code ?? "";
  if (q.length < 6 || q.length > 400) continue;
  const exact = texts.some(([, t]) => t.includes(q));
  const tok = (q.match(/CVE-\d{4}-\d+|0x[0-9a-fA-F]{40,64}|[a-z0-9-]+\.(?:badssl\.com|info|xyz|com|org)/g) ?? []).filter((t) => !["example.com", "github.com", "gmail.com", "example.org", "wikipedia.org", "binance.com", "appspot.com", "take.com"].includes(t));
  const tokDev = tok.some((t) => texts.some(([f, x]) => /^(track1-miner\/(miner\/(src|test)|tools)\/)/.test(f) && x.includes(t)));
  if (exact || tokDev) dev.push(c.id);
}
console.log("DEV_IDS", JSON.stringify(dev), dev.length);
