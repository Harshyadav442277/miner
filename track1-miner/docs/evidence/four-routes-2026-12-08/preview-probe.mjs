// usage: node preview-probe.mjs <preview-url> <deploy miner dir> <out.json> <gapMs> <questions.json...>
// Probes a protected preview through `vercel curl`.
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";

const run = promisify(execFile);
const [, , base, cwd, outFile, gap, ...files] = process.argv;
const VC = `${process.env.APPDATA}/npm/node_modules/vercel/dist/vc.js`;
const out = [];
for (const f of files) {
  for (const c of JSON.parse(readFileSync(f, "utf8"))) {
    const u = new URL(c.route, base);
    for (const [k, v] of Object.entries(c.params)) u.searchParams.set(k, v);
    const t = Date.now();
    let body;
    try {
      const { stdout } = await run(process.execPath, [VC, "curl", u.toString(), "--scope", "wukong4"], { cwd, timeout: 90_000, maxBuffer: 4e6 });
      const at = stdout.indexOf("{");
      try { body = JSON.parse(stdout.slice(at)); } catch { body = stdout.slice(0, 600); }
    } catch (e) {
      body = String(e.stderr || e.message).slice(0, 400);
    }
    out.push({ ...c, ms_with_cli: Date.now() - t, body });
    writeFileSync(outFile, JSON.stringify(out, null, 1));
    const b = body ?? {};
    const short = typeof b === "string" ? b : [
      b.verdict && `verdict=${b.verdict}`, b.confidence !== undefined && `conf=${b.confidence}`, b.error && `error=${b.error}`,
      b.matched !== undefined && `matched=${b.matched}`, b.price_usd !== undefined && `price_usd=${b.price_usd}`,
      b.brief && `BRIEF: ${b.brief}`, `ANSWER: ${String(b.reply ?? b.answer ?? b.message ?? "").slice(0, 300).replace(/ screened against.*/s, "")}`,
    ].filter(Boolean).join(" | ");
    console.log(`[${c.id}] ${JSON.stringify(c.params).slice(0, 110)}\n  ${short}`);
    await new Promise((r) => setTimeout(r, Number(gap)));
  }
}
