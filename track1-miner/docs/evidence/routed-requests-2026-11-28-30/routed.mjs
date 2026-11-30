import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";
const get = (o) => new Promise((res) => execFile("curl", ["-4", "-s", "--max-time", "60", "-A", "Mozilla/5.0",
  `https://devnode.telegraphprotocol.com/daemon/api/questions?limit=100&offset=${o}`], { maxBuffer: 64 << 20 },
  (_e, b) => { try { res(JSON.parse(b).results ?? []); } catch { res([]); } }));
const ours = []; let oldest = "";
for (let p = 0; p < 200; p += 8) {
  const batch = (await Promise.all([...Array(8)].map((_, i) => get((p + i) * 100)))).flat();
  for (const r of batch) if (r.routing?.miner_slug === "livecert") ours.push({ created_at: r.created_at, intent: r.routing.intent, source: r.source, type: r.type, routing_mode: r.routing_mode, status: r.status, cost_usd: r.execution?.cost_usd ?? null, signal_hash: r.signal_hash });
  oldest = batch.at(-1)?.created_at ?? oldest;
  if (oldest < "2026-11-28") break;
}
const since = ours.filter((r) => r.created_at >= "2026-11-28");
const c = (k) => since.reduce((m, r) => (m[r[k]] = (m[r[k]] ?? 0) + 1, m), {});
console.log("oldest read", oldest, "| livecert rows since 11-28:", since.length);
console.log("source", c("source")); console.log("routing_mode", c("routing_mode")); console.log("type", c("type")); console.log("status", c("status"));
console.log("paid usd", since.reduce((s, r) => s + (r.cost_usd ?? 0), 0).toFixed(2), "| distinct intents", new Set(since.map((r) => r.intent)).size);
writeFileSync("routed-livecert.json", JSON.stringify({ source: "https://devnode.telegraphprotocol.com/daemon/api/questions", read_at: new Date().toISOString(), rows: since }, null, 1));
