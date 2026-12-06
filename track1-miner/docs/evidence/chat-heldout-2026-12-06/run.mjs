// Runs a cases file against a /chat endpoint and writes every reply in full, flushing after each case.
// node run.mjs <cases.json> <base-url> <out.json> [--cat name] [--ids a,b] [--delay ms] [--long-delay ms]
// Production shares a 12K-tokens-a-minute long-call budget and a 6-a-minute fallback cap with live traffic, so the default
// spacing is 10 s and 25 s after a message over 2,000 characters. A row whose body.error is upstream_unavailable is a
// budget or model outage until re-run, never a quality failure: it is marked `budget_suspect`.
// No credential is read or sent; only the case's message goes out.
import { readFileSync, writeFileSync, renameSync } from "node:fs";

const [casesPath, base, out, ...rest] = process.argv.slice(2);
const opt = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
const cat = opt("--cat"), ids = opt("--ids")?.split(","), delay = Number(opt("--delay") ?? 10000), longDelay = Number(opt("--long-delay") ?? 25000);
const doc = JSON.parse(readFileSync(casesPath, "utf8"));
const cases = doc.cases.filter((c) => (!cat || c.category === cat) && (!ids || ids.includes(c.id)));
const text = (c) => (c.message !== undefined ? c.message : (c.parts ? c.parts.map((p) => (p.repeat ? p.text.repeat(p.repeat) : p.text)).join("") : ""));
const results = [];
const flush = () => {
  const tmp = `${out}.tmp`;
  writeFileSync(tmp, JSON.stringify({ base, started_at, cases_file: casesPath, results }, null, 1));
  renameSync(tmp, out);
};
const started_at = new Date().toISOString();
for (const c of cases) {
  const message = text(c);
  const u = new URL("/chat", base);
  u.searchParams.set("message", message);
  const t0 = Date.now();
  let status = 0, body = null, raw = "", err = null;
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(30_000) });
    status = r.status;
    raw = await r.text();
    try { body = JSON.parse(raw); } catch { body = null; }
  } catch (e) { err = String(e?.message ?? e); }
  results.push({ id: c.id, category: c.category, message_chars: message.length, message_head: message.slice(0, 160), status, ms: Date.now() - t0,
    error: err, budget_suspect: body?.error === "upstream_unavailable" || undefined, deployment: body?.receipt?.deployment,
    raw_head: body ? undefined : raw.slice(0, 400), body });
  process.stdout.write(`${c.id} ${status} ${Date.now() - t0}ms${body?.error ? ` ${body.error}` : ""}\n`);
  flush();
  await new Promise((r) => setTimeout(r, message.length > 2000 ? longDelay : delay));
}
