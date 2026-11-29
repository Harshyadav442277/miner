#!/usr/bin/env node
/**
 * Disqualification alarm. Two scoring epochs in a row without a usable answer disqualify a miner from an intent
 * until the owner calls requalifyMiner (anjoman.ai/docs/miners/requalify-miner), and nothing tells the owner.
 *
 *   node track1-miner/tools/status-alarm.mjs [--issue]     env: MINER_SLUG, REGISTRATION_ID, EXPECT_INTENTS
 *
 * Exit 0: every intent is online. Exit 1: some are not; with --issue, opens one GitHub issue (none if one is open).
 * Exit 2: the node could not be read, which is not evidence either way.
 */
import { execFileSync } from "node:child_process";

const NODE = process.env.TELEGRAPH_NODE ?? "https://devnode.telegraphprotocol.com";
const SLUG = process.env.MINER_SLUG || "livecert";
const REG = process.env.REGISTRATION_ID || "6126";
const EXPECT = Number(process.env.EXPECT_INTENTS || 44);
const LABEL = "disqualified";

let rows;
try {
  // curl -4: Node's fetch can hang on IPv6 from the owner's machine.
  const url = `${NODE}/miner-status?miner=${encodeURIComponent(SLUG)}&limit=200`;
  const body = execFileSync("curl", ["-4", "-sS", "--fail", "--max-time", "60", "--retry", "2", url], { encoding: "utf8" });
  rows = JSON.parse(body).statuses.filter((r) => r.miner_slug === SLUG);
} catch (e) {
  console.log(`status unreadable: ${String(e.message).split("\n")[0]}`);
  process.exit(2);
}

const bad = rows.filter((r) => r.status !== "online");
if (!bad.length && rows.length >= EXPECT) {
  console.log(`${SLUG}: ${rows.length} intents online`);
  process.exit(0);
}

const report = [
  `${SLUG}: ${bad.length} intent(s) not online; the node lists ${rows.length} of ${EXPECT} expected.`,
  ...bad.map((r) => `- ${r.intent_id}: ${r.status} (${r.reason || "no reason"}, ${r.updated_at})`),
  "",
  "To restore, first fix the cause, then (owner only, LiveCert wallet, Sepolia):",
  "1. https://sepolia.etherscan.io/address/0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b#writeProxyContract",
  "   (the Diamond's Write as Proxy tab; never the facet or implementation page).",
  `2. requalifyMiner, registrationId ${REG}, intent = the exact string above. One transaction per intent.`,
  "Do not send a transaction that the wallet says will fail. Docs: https://anjoman.ai/docs/miners/requalify-miner",
].join("\n");
console.log(report);

if (process.argv.includes("--issue")) {
  const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" }).trim();
  gh("label", "create", LABEL, "--color", "b60205", "--force");
  if (gh("issue", "list", "--label", LABEL, "--state", "open", "--json", "number", "-q", ".[].number")) {
    console.log("an alarm issue is already open");
  } else {
    console.log(gh("issue", "create", "--label", LABEL, "--title", "Miner intent not online", "--body", report));
  }
}
process.exit(1);
