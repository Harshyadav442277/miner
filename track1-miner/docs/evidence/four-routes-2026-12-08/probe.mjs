// usage: node probe.mjs <questions.json> <out.json> [base] [gapMs]
// questions: [{ id, route, params, note }]
import { readFileSync, writeFileSync } from "node:fs";

const [, , inFile, outFile, base = "https://miner-wine.vercel.app", gap = "1500"] = process.argv;
const cases = JSON.parse(readFileSync(inFile, "utf8"));
const out = [];
for (const c of cases) {
  const u = new URL(c.route, base);
  for (const [k, v] of Object.entries(c.params)) u.searchParams.set(k, v);
  const t = Date.now();
  let status = 0;
  let body;
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(25000) });
    status = r.status;
    const text = await r.text();
    try { body = JSON.parse(text); } catch { body = text.slice(0, 500); }
  } catch (e) {
    body = String(e);
  }
  out.push({ ...c, status, ms: Date.now() - t, body });
  writeFileSync(outFile, JSON.stringify(out, null, 1));
  const b = body ?? {};
  const short = typeof b === "string" ? b : [
    b.verdict && `verdict=${b.verdict}`,
    b.confidence !== undefined && `conf=${b.confidence}`,
    b.error && `error=${b.error}`,
    b.matched !== undefined && `matched=${b.matched}`,
    b.price_usd !== undefined && `price_usd=${b.price_usd}`,
    b.brief && `BRIEF: ${b.brief}`,
    `ANSWER: ${String(b.reply ?? b.answer ?? b.message ?? "").slice(0, 420)}`,
  ].filter(Boolean).join(" | ");
  console.log(`\n[${c.id}] ${c.route} ${JSON.stringify(c.params).slice(0, 220)}\n  ${status} ${Date.now() - t}ms ${short}`);
  await new Promise((r) => setTimeout(r, Number(gap)));
}
