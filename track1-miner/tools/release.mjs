/**
 * Release one commit of the miner: clean tree, tests, preview, probes, production, probes again, rollback if they fail.
 * Run by .github/workflows/deploy.yml, or on the owner's PC, where the Vercel login is:
 *   node track1-miner/tools/release.mjs <sha> [--preview-only]
 * It never pushes, signs, or touches the registration. The .claude/skills/release-miner steps, in one command.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// TG_REPO: deploy-miner.cmd runs a copy of this file taken from the commit, so the repo is named to it.
const REPO = process.env.TG_REPO ?? resolve(dirname(fileURLToPath(import.meta.url)), "../..");
// On GitHub (deploy.yml) the CLI reads VERCEL_TOKEN itself. Given as --token it reached curl in `vercel curl`, and every answer was empty.
const SCOPE = "--scope wukong4";
const PROD = "https://miner-wine.vercel.app";
const arg = process.argv[2] ?? "";
const log = [];
const say = (s) => { console.log(s); log.push(s); };

/** Every argument below is fixed text or a checked value, so a shell string is safe; npx is a .cmd on Windows and needs one. */
function sh(cmd, cwd, show = true) {
  const r = spawnSync(cmd, { cwd, shell: true, encoding: "utf8", maxBuffer: 64e6, timeout: 15 * 60_000 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  log.push(`$ ${cmd}\n${out.slice(-6000)}`);
  if (show && r.status !== 0) console.log(out.slice(-3000));
  return { ok: r.status === 0, out, stdout: r.stdout ?? "" };
}

/** [path, what the answer must show, must it pass?]. Free upstreams can be out, so one of those missing is reported; seven missing stop a release. "+" is a space. */
const PROBES = [
  ["/health", /livecert/, true],
  ["/ssl-check?query=github.com", /valid/i, true],
  ["/convert?query=EUR/USD+rate+on+15+November+2026", /"answer":"(?!15)[^"]*EUR/, true],
  ["/gas-price?query=Compare+gas+prices+on+Base+and+Arbitrum", /Base .*Arbitrum .*is the lowest/, false],
  ["/token-supply?query=What+is+the+total+supply+of+USDC+on+chain+8453", /[Bb]ase/, false],
  ["/stock-price?query=What+did+Apple+close+at+on+1+December+2026", /2026-12-01/, false],
  ["/company-registry?query=What+is+the+LEI+of+Siemens+AG", /its LEI is|LEI is/, false],
  ["/papers?query=Papers+by+Geoffrey+Hinton+on+capsule+networks", /by Geoffrey Hinton/, false],
  ["/event-outcome?query=Did+Argentina+win+the+2026+World+Cup", /^(?!.*Group [A-L]\b)/s, false],
  ["/news-search?query=What+happened+with+Boeing+this+week", /coverage of Boeing/, false],
  ["/financial?query=What+is+the+dividend+yield+of+Coca-Cola", /dividend yield/i, false],
  ["/wallet-balance?query=ETH+balance+of+0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045+on+ethereum", /at block [\d,]+/, false],
  ["/cross-chain?query=Compare+0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48+across+ethereum+and+base", /Not consistent/, false],
  ["/cross-chain?query=Does+the+Ethereum+block+header+held+by+Base+match+Ethereum", /Verified: Base holds/, false],
  ["/hashprice?block_height=980607", /46855\.304829/, false],
  ["/swap-route?pair=ETH/USDC", /"amount_out":\d+/, false],
  ["/swap-route?pair=PEPE/ETH", /"amount_out":\d+/, false],
  ["/classify?categories=sports|politics|tech&text=The+quarterback+threw+three+touchdowns", /"category":"sports"/, false],
  ["/fraud-check?subject=Three+cash+deposits+of+9900+dollars+at+different+branches+on+the+same+day", /"risk_score":0\.\d/, false],
  ["/security-review?target=0x6982508145454Ce325dDbE47a25d4ec3d2311933", /"vulnerability_count":\d/, false],
  ["/security-review?target=https://github.com/advisories/GHSA-jf85-cpcp-j695", /CVE-2019-10744/, false],
  ["/vuln-triage?cve_id=CVE-2021-44228", /"cvss_base_score":10\b/, false],
  ["/email-security?domain=paypal.com", /"lookup_ok":true/, false],
  ["/crypto-price?query=price+of+JUP+in+USD", /"price":(?:0\.0?[1-9]|[1-9])/, false],
  ["/hashprice?query=What+was+the+Bitcoin+hashprice+on+1+January+2025", /"block_height":877398/, false],
  ["/vuln-triage?query=Is+log4shell+exploited", /CVE-2021-44228/, false],
  ["/token-supply?query=total+supply+of+BONK+on+Solana", /"chain":"solana"/, false],
  ["/company-registry?query=Is+Tesco+PLC+active+and+what+is+its+LEI", /2138002P5RNKC5W2JZ46/, false],
  ["/web-search?query=Will+Alembic+Lurasidone+Hydrochloride+be+approved", /ANDA213248/, false],
  ["/sanctions-screen?name=M/T+Long+Xing+627", /"matched":true/, true],
  ["/sanctions-screen?name=Microsoft+Corporation", /"matched":false/, true],
  ["/sanctions-screen?query=Are+Toyota+and+Honda+and+Gazprombank+sanctioned", /^(?!.*"matched":false)/s, true],
  ["/storm-alert?query=Is+there+a+hurricane+warning+for+Miami", /(?:No|Yes): /, false],
  ["/research?query=Find+clinical+trials+for+CRISPR", /lists [\d,]+ registered studies/, false],
  ["/token-holders?query=How+many+addresses+hold+0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82+on+bsc", /"holders":\d+/, false],
];

function probe(read) {
  let hard = 0, soft = 0;
  for (const [path, want, must] of PROBES) {
    const body = read(path);
    // An empty answer passes nothing: a "must not say" pattern matches it.
    const ok = body.trim() !== "" && want.test(body);
    if (!ok && must) hard++;
    if (!ok && !must) soft++;
    say(`  ${ok ? "ok  " : must ? "FAIL" : "look"}  ${path}${ok ? "" : `\n        ${body.trim().slice(0, 260)}`}`);
  }
  if (soft > 6) say(`  ${soft} optional questions missed; that is more than free upstreams explain.`);
  return hard + (soft > 6 ? 1 : 0);
}

function finish(code, message) {
  say(`\n${message}`);
  mkdirSync(TREES, { recursive: true });
  const file = join(TREES, `release-${arg.slice(0, 8)}.log`);
  writeFileSync(file, log.join("\n"));
  console.log(`Log: ${file}`);
  process.exit(code);
}

const TREES = process.env.TG_DEPLOY_DIR ?? (process.platform === "win32" ? "C:/Users/hyada/tg-deploy" : "/tmp/tg-deploy");
if (!/^[0-9a-f]{8,40}$/.test(arg)) finish(2, "Name the commit to release.");
const link = join(REPO, "track1-miner/miner/.vercel/project.json");
if (!existsSync(link)) finish(2, `The Vercel project link is missing: ${link}`);

say(`1/6 Clean copy of ${arg}`);
const tree = join(TREES, `m${arg.slice(0, 8)}`);
const app = join(tree, "track1-miner/miner");
if (!existsSync(app) && !sh(`git worktree add --detach "${tree}" ${arg}`, REPO).ok) finish(1, "Stopped: the clean copy could not be made. Nothing was deployed.");
if (!sh("git rev-parse HEAD", tree).stdout.startsWith(arg) || sh("git status --porcelain", tree).stdout.trim()) finish(1, `Stopped: ${tree} is not a clean copy of ${arg}. Nothing was deployed.`);
mkdirSync(join(app, ".vercel"), { recursive: true });
copyFileSync(link, join(app, ".vercel/project.json"));

say("2/6 Install and unit tests (about two minutes)");
if (!sh("npm ci", app).ok || !sh("npm run test:unit", app).ok) finish(1, "Stopped: the tests did not pass here. Nothing was deployed.");

say("3/6 Vercel account and the build live now");
say(`  signed in as ${sh("npx --yes vercel whoami", app).stdout.trim() || "nobody"}`);
const urlOf = (s) => s.match(/https:\/\/miner-[a-z0-9]+-wukong4\.vercel\.app/)?.[0] ?? null;
const before = urlOf(sh(`npx --yes vercel inspect ${PROD} ${SCOPE}`, app).out);
if (!before) finish(1, "Stopped: Vercel did not name the live build, so there would be nothing to roll back to. If it says you are signed out, run `npx vercel login` and start again. Nothing was deployed.");
say(`  live now, and the rollback target: ${before}`);

say("4/6 Preview");
const preview = urlOf(sh(`npx --yes vercel ${SCOPE} --yes`, app).out);
if (!preview) finish(1, "Stopped: the preview did not build. Production is unchanged.");
say(`  ${preview}`);
if (probe((p) => { const r = sh(`npx --yes vercel curl "${preview}${p}" ${SCOPE}`, app, false); if (!r.stdout.trim()) say(`  no answer: ${r.out.trim().slice(-300)}`); return r.stdout; })) finish(1, "Stopped: the preview did not pass its probes. Production is unchanged.");
if (process.argv.includes("--preview-only")) finish(0, "Preview only. Production is unchanged.");

say("5/6 Production");
const live = urlOf(sh(`npx --yes vercel --prod ${SCOPE} --yes`, app).out);
if (!live) finish(1, `The production build failed. Check ${PROD}/health; the earlier build is ${before}.`);
sh(`npx --yes vercel promote ${live} ${SCOPE} --yes`, app, false); // 409 "already the current production deployment" is good
await new Promise((r) => setTimeout(r, 15_000));
const now = urlOf(sh(`npx --yes vercel inspect ${PROD} ${SCOPE}`, app).out);
const answers = new Map();
for (const [p] of PROBES) answers.set(p, await fetch(PROD + p, { signal: AbortSignal.timeout(60_000) }).then((r) => r.text()).catch((e) => String(e)));
if (now !== live || probe((p) => answers.get(p))) {
  const back = sh(`npx --yes vercel promote ${before} ${SCOPE} --yes`, app).ok;
  finish(1, back ? `Rolled back to ${before}: production did not pass its probes.` : `ROLL BACK BY HAND: npx vercel promote ${before} ${SCOPE}`);
}

// Not preflight.mjs: its model questions used up the day's free Groq calls on 26 December, and paid callers got outages. Run it by hand.
say("6/6 Registration");
console.log(sh(`node "${join(tree, "track1-miner/tools/watch.mjs")}" --registration-id ${process.env.REGISTRATION_ID ?? 7187} --base-url ${PROD} --once`, tree, false).out);
finish(0, `LIVE: ${live} (${arg.slice(0, 8)}). To undo: npx vercel promote ${before} ${SCOPE}`);
