#!/usr/bin/env node
/**
 * Recent epochs for every intent of a registration: our score and rank beside the rank-1 score, worst gap first.
 *
 *   node track1-miner/tools/recent-scores.mjs <sinceISO> [out.json]     env: REGISTRATION_ID (6126), MINER_SLUG
 *
 * epoch-history.mjs pages through every row of every intent and no longer finished inside 15 minutes (2026-11-29).
 * This reads the newest 300 rows per intent, all intents at once.
 */
import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";

const NODE = process.env.TELEGRAPH_NODE ?? "https://devnode.telegraphprotocol.com";
const SLUG = process.env.MINER_SLUG ?? "livecert";
const REG = process.env.REGISTRATION_ID ?? "6126";
const [since, out] = process.argv.slice(2);
if (!since) {
  console.error("usage: node recent-scores.mjs <sinceISO> [out.json]");
  process.exit(2);
}
// curl -4: Node's fetch can hang on IPv6 from the owner's machine.
const get = (path) => new Promise((resolve) => execFile("curl", ["-4", "-s", "--max-time", "40", "-A", "Mozilla/5.0", `${NODE}${path}`],
  { maxBuffer: 64 << 20 }, (_e, body) => { try { resolve(JSON.parse(body)); } catch { resolve(null); } }));

const reg = await get(`/api/miners/${REG}`);
const intents = (reg?.miner?.supported_intents ?? []).map((x) => x.intent_id ?? x);
if (!intents.length) {
  console.error(`registration ${REG} lists no intents`);
  process.exit(1);
}
const result = {};
await Promise.all(intents.map(async (intent) => {
  const pages = await Promise.all([0, 100, 200].map((o) => get(`/scores?intent=${encodeURIComponent(intent)}&limit=100&offset=${o}`)));
  const byEpoch = new Map();
  for (const r of pages.flatMap((p) => p?.scores ?? [])) {
    const e = byEpoch.get(r.epoch_id) ?? { epoch: r.epoch_id, top: null, ours: null, at: r.scored_at };
    if (r.rank === 1) e.top = r.score;
    if (r.miner_slug === SLUG) e.ours = { score: r.score, rank: r.rank, at: r.scored_at, failure_reason: r.failure_reason || null };
    byEpoch.set(r.epoch_id, e);
  }
  result[intent] = [...byEpoch.values()].filter((e) => e.at > since).sort((a, b) => a.epoch - b.epoch);
}));
if (out) writeFileSync(out, JSON.stringify({ fetched_at_utc: new Date().toISOString(), since, slug: SLUG, intents: result }, null, 1) + "\n");
const rows = Object.entries(result).map(([intent, es]) => {
  const ours = es.filter((e) => e.ours);
  const avg = ours.length ? ours.reduce((a, e) => a + e.ours.score, 0) / ours.length : 0;
  const top = es.length ? es.reduce((a, e) => a + (e.top ?? 0), 0) / es.length : 0;
  return { intent, n: ours.length, avg, top, line: es.map((e) => `${e.epoch}:${e.ours ? `${e.ours.score.toFixed(2)}/r${e.ours.rank}` : "-"}[${(e.top ?? 0).toFixed(2)}]`).join(" ") };
}).sort((a, b) => (b.top - b.avg) - (a.top - a.avg));
for (const r of rows) console.log(`${r.intent.replace(/_GENERAL$/, "").padEnd(26)} n${r.n} ours ${r.avg.toFixed(2)} top ${r.top.toFixed(2)} | ${r.line}`);
