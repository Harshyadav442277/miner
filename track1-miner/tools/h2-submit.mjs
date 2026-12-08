#!/usr/bin/env node
/**
 * Season II submission by wallet signature (anjoman.ai/docs/using/hackathon-submission-api).
 *
 * Serves a page on 127.0.0.1 where the owner signs each entry in their own wallet. The entry text is read from the
 * two SUBMISSION_PACK.md files. The relay forwards one signed request to the organisers' API and never stores or
 * prints a signature. No private key is read anywhere.
 *
 *   node track1-miner/tools/h2-submit.mjs [results.jsonl]      then open http://127.0.0.1:8787 in the wallet browser
 *   node track1-miner/tools/h2-submit.mjs --check              field check with a dummy signature; submits nothing
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extraEntries, refreshStatus } from "./h2-extra-entries.mjs";

const WALLET = "0xdAd201ef02f5C1FBB8f9e931AE9B7c1bF493A39e";
const API = "https://backend.telegraphprotocol.com";
const PORT = 8787;
const CHECK = process.argv[2] === "--check";
const RESULTS = (!CHECK && process.argv[2]) || join(tmpdir(), "h2-submit-results.jsonl");
const EVAL_ROW = "d96afd4eccf8cfce2c95b5c7395f1db353966c69514795251e333d52e7af5e1f";
const SHOWCASE = "Showcase permission: yes, Telegraph may share our text and video publicly; yes to buyer introductions.";
const SLUGS = {
  "institutional markets": "institutional-markets", "legal": "legal", "conflict intelligence": "conflict-intelligence",
  "consumer platform": "consumer-platform", "personal agent": "personal-agent", "asset management": "asset-management",
  "web3 native and defi": "web3-defi", "stablecoin": "stablecoin", "mining & power": "mining-and-power",
  "model economy": "model-economy",
};

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
/** The first fenced block after a "**Title" line. */
function block(text, title) {
  const at = text.indexOf(`**${title}`);
  const m = at < 0 ? null : /```\n([\s\S]*?)\n```/.exec(text.slice(at));
  if (!m) throw new Error(`pack has no block "${title}"`);
  return m[1].trim();
}
const slug = (name) => {
  const s = SLUGS[name.trim().toLowerCase()];
  if (!s) throw new Error(`unknown mission "${name}"`);
  return s;
};
const links = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);

function entries() {
  const m = read("../docs/SUBMISSION_PACK.md");
  const missions = m.slice(m.indexOf("**Missions**"), m.indexOf("**Miner-Intent pairs**"));
  const miner = {
    id: "miner-6347", track: "MINER", item: "6347", path: "/hackathon/signed/submissions",
    body: {
      projectName: block(m, "Project name"), githubUrl: block(m, "GitHub repository"),
      accessUrl: block(m, "Working or reviewer-access link"), demoUrl: block(m, "Demo video"),
      missions: [...missions.matchAll(/^- (.+)$/gm)].map((x) => slug(x[1])),
      howToRun: block(m, "How to run it"),
      evidence: `${block(m, "Evidence")}\nThis entry is for registration 6347 and replaces any earlier entry for 6126.\n${SHOWCASE}`,
      publicSummary: block(m, "Short public summary"), contentLinks: links(block(m, "Links to updates")),
      details: { pairs: block(m, "Miner-Intent pairs"), consumption: block(m, "Consumption claims") },
    },
  };

  const e = read("../../track2/SUBMISSION_PACK.md");
  const growth = links(block(e, "Growth links"));
  const parts = e.split(/^## Entry \d+: /m).slice(1);
  if (parts.length !== 4) throw new Error(`expected 4 evaluator entries, found ${parts.length}`);
  const evaluators = parts.map((p) => {
    const reg = /^registration (\d+)/.exec(p)?.[1];
    const common = {
      projectName: block(p, "Project name"),
      githubUrl: reg ? "https://github.com/Harshyadav442277/telegraph-factscore" : "https://github.com/Harshyadav442277/miner",
      accessUrl: block(p, "Reviewer link"),
      missions: /Missions: \*\*([^*]+)\*\*/.exec(p)[1].split(",").map(slug),
      howToRun: block(p, "How to run it"), publicSummary: block(p, "Short public summary"), contentLinks: growth,
    };
    if (!reg) {
      const evidence = `${block(p, "Intent / version")}\n\n${block(p, "Results and baseline")}\n\n${block(p, "Evidence")}\n` +
        `This one entry stands for the whole 144-row upload.\n${SHOWCASE}`;
      return { id: "eval-material", track: "EVAL", item: EVAL_ROW, path: "/hackathon/signed/eval-submissions", body: { ...common, evidence } };
    }
    return {
      id: `wasm-${reg}`, track: "WASM", item: reg, path: "/hackathon/signed/submissions",
      body: {
        ...common, evidence: `${block(p, "Evidence")}\n${SHOWCASE}`,
        details: { intent: block(p, "Intent"), version: block(p, "Version"), baseline: block(p, "Results and baseline") },
      },
    };
  });
  return [miner, ...evaluators, ...truthSources(), ...extraEntries(SHOWCASE)];
}

/** The two single-row truth sources for deterministic intents (not in the pack: one row each). */
function truthSources() {
  const entry = (id, item, intent, missions, what) => ({
    id, track: "EVAL", item, path: "/hackathon/signed/eval-submissions",
    body: {
      projectName: `LiveCert truth source: ${intent}`,
      githubUrl: "https://github.com/Harshyadav442277/miner", ...(missions.length ? { missions } : {}),
      accessUrl: `https://devnode.telegraphprotocol.com/api/evalpool/status?intent_id=${intent}`,
      publicSummary: what,
      evidence: `One truth_source row for ${intent}, row hash ${item}, status eligible on 2026-12-07. Read with GET /api/evalpool/submissions/mine?submitter=${WALLET}&intent_id=${intent}. We do not claim it has been used in a ranking.
GitHub user that starred the bounties repository: Harshyadav442277.
${SHOWCASE}`,
    },
  });
  return [
    entry("truth-malware", "3346d426f0bed4d4202590ae18ab0630d1655b50b05fdf2e6489aae22a8e060b", "MALWARE_DETECTION_HASH", [],
      "A truth source for file-hash malware checks: CIRCL hashlookup's KnownMalicious field by SHA-256 (data licensed CC BY by CIRCL). A hit names a malware database; no field is not evidence either way."),
    entry("truth-weather", "d11ea784442e4c6e758b4fa30d0c328bc356fd17a110d8f56ec26c0aaa23711a", "WEATHER_CHECK_TEMPERATURE",
      ["stablecoin", "resources-and-agriculture", "personal-agent", "mining-and-power"],
      "A truth source for current temperature checks, uploaded on 2026-11-02 and eligible in the node's pool."),
  ];
}

const message = (action, entry, issued) => [
  "Telegraph Hackathon S2", `Action: ${action}`,
  ...(entry ? [`Track: ${entry.track}`, `Item: ${entry.item}`, `Account: ${WALLET}`] : []),
  `Issued: ${issued}`,
].join("\n");

const post = async (path, body) => {
  const r = await fetch(API + path, {
    method: "POST", headers: { "content-type": "application/json", "user-agent": "h2-submit/1.0" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  });
  const text = await r.text();
  let reply;
  try { reply = JSON.parse(text); } catch { reply = text.slice(0, 500); }
  return { status: r.status, reply };
};

if (CHECK) {
  await refreshStatus();
  // A signature of zeros cannot create anything. 401 means every field passed validation first.
  for (const e of entries()) {
    const dummy = { contactName: "Field Check", contactEmail: "check@example.com", discordUsername: "field_check" };
    const out = await post(e.path, { ...e.body, ...dummy, message: message("submit", e, new Date().toISOString()), signature: `0x${"0".repeat(130)}` });
    const sizes = [e.body.evidence, e.body.howToRun, e.body.publicSummary].map((s) => s?.length ?? 0).join("/");
    console.log(e.id, out.status, JSON.stringify(out.reply.message ?? out.reply).slice(0, 400), `| chars ${sizes} | ${e.body.missions?.length ?? 0} missions`);
  }
  process.exit(0);
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Entry ids already accepted, from the results file. */
const accepted = () => new Map(!existsSync(RESULTS) ? [] : readFileSync(RESULTS, "utf8").split(/\r?\n/).filter(Boolean)
  .map((l) => JSON.parse(l)).filter((r) => r.entryId).map((r) => [r.id, r.entryId]));

const page = (list, done = accepted()) => `<!doctype html><meta charset="utf-8"><title>LiveCert H2 submit</title>
<style>body{font:15px system-ui;max-width:820px;margin:24px auto;padding:0 16px}input{width:100%;padding:8px;margin:4px 0 10px}
button{padding:8px 14px;margin:4px 6px 4px 0}pre{white-space:pre-wrap;background:#f4f4f4;padding:10px;font-size:12px}
.box{border:1px solid #ccc;border-radius:8px;padding:12px;margin:12px 0}.ok{color:#0a7a2f}.bad{color:#b00020}</style>
<h2>Season II submission</h2><p>Wallet must be <code>${WALLET}</code>. Each button opens one signature request. No transaction, no gas.</p>
<p><button id="connect">1. Connect wallet</button> <span id="who"></span></p>
<label>Contact name<input id="contactName"></label><label>Contact email<input id="contactEmail" value="hyadav42774@gmail.com"></label>
<label>Discord username<input id="discordUsername"></label>
<div class="box"><button data-list>2. Test: list my API entries</button><div id="out-list"></div></div>
<div class="box"><button id="all"><b>Sign all remaining, one after another</b></button> MetaMask opens once per entry.</div>
${list.map((e, i) => `<div class="box"><b>${i + 3}. ${esc(e.body.projectName)}</b> (${e.track} ${e.item.slice(0, 12)})
<details><summary>What will be sent</summary><pre>${esc(JSON.stringify(e.body, null, 2))}</pre></details>
${done.has(e.id) ? `<p class="ok">Already submitted: ${esc(done.get(e.id))}</p>` : `<button data-id="${e.id}">Sign and submit</button><div id="out-${e.id}"></div>`}</div>`).join("")}
<script>
const WALLET=${JSON.stringify(WALLET)};const items=${JSON.stringify(Object.fromEntries(list.map((e) => [e.id, { track: e.track, item: e.item }])))};
const $=(i)=>document.getElementById(i);let account=null;
for(const k of ["contactName","discordUsername"]){try{$(k).value=localStorage.getItem(k)||""}catch{}$(k).oninput=()=>{try{localStorage.setItem(k,$(k).value)}catch{}}}
const show=(id,cls,text)=>{const d=$("out-"+id);d.className=cls;d.textContent=text};
async function connect(){if(!window.ethereum)throw new Error("No wallet in this browser. Open this page where MetaMask is installed.");
const a=await ethereum.request({method:"eth_requestAccounts"});if(a[0].toLowerCase()!==WALLET.toLowerCase()){account=null;throw new Error("Wrong account "+a[0]+". Switch MetaMask to "+WALLET+".")}
account=a[0];$("who").textContent="connected "+account;}
$("connect").onclick=()=>connect().catch(e=>$("who").textContent=e.message);
async function sign(action,entry){await connect();const lines=["Telegraph Hackathon S2","Action: "+action];
if(entry)lines.push("Track: "+entry.track,"Item: "+entry.item,"Account: "+WALLET);lines.push("Issued: "+new Date().toISOString());
const msg=lines.join("\\n");const hex="0x"+[...new TextEncoder().encode(msg)].map(b=>b.toString(16).padStart(2,"0")).join("");
return {message:msg,signature:await ethereum.request({method:"personal_sign",params:[hex,account]})};}
async function send(id,signed,contact){const r=await fetch("/send",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id,...signed,contact})});return r.json();}
document.querySelector("[data-list]").onclick=async()=>{try{const out=await send("list",await sign("list"));
show("list",out.status<300?"ok":"bad",out.status+" "+JSON.stringify(out.reply).slice(0,600))}catch(e){show("list","bad",e.message)}};
document.querySelectorAll("[data-id]").forEach(b=>b.onclick=async()=>{const id=b.dataset.id;try{
const contact={};for(const k of ["contactName","contactEmail","discordUsername"]){contact[k]=$(k).value.trim();if(!contact[k])throw new Error("Fill in "+k+" first.")}
b.disabled=true;show(id,"","waiting for your signature...");const out=await send(id,await sign("submit",items[id]),contact);
const ok=out.status<300;show(id,ok?"ok":"bad",(ok?"SUBMITTED. entry id "+(out.reply.id??"?"):"refused "+out.status+": "+JSON.stringify(out.reply.message??out.reply)));b.disabled=ok;
if(!ok&&items[id].track==="EVAL"&&!items[id].item.startsWith("0x")&&(out.status===400||out.status===403)){items[id].item="0x"+items[id].item;b.textContent="Retry with 0x row hash";}
}catch(e){b.disabled=false;show(id,"bad",e.message)}});
$("all").onclick=async()=>{$("all").disabled=true;for(const b of document.querySelectorAll("[data-id]")){if(b.disabled)continue;b.scrollIntoView({block:"center"});await b.onclick()}$("all").disabled=false};
</script>`;

const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const server = createServer(async (req, res) => {
  const reply = (code, type, body) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
  if (!HOSTS.has(req.headers.host)) return reply(403, "text/plain", "local only");
  if (req.method === "GET" && req.url === "/") { await refreshStatus(); return reply(200, "text/html; charset=utf-8", page(entries())); }
  if (req.method !== "POST" || req.url !== "/send" || req.headers["content-type"] !== "application/json") return reply(404, "text/plain", "not found");
  let raw = "";
  req.on("data", (d) => { raw += d; if (raw.length > 20000) req.destroy(); });
  req.on("end", async () => {
    let out, id = "?";
    try {
      const { id: wanted, message: msg, signature, contact } = JSON.parse(raw);
      id = wanted;
      if (id === "list") out = await post("/hackathon/signed/submissions/list", { message: msg, signature });
      else {
        const e = entries().find((x) => x.id === id);
        if (!e || !msg.includes(`Track: ${e.track}\n`) || !msg.includes(`Account: ${WALLET}\n`)) throw new Error("unknown entry");
        out = await post(e.path, { ...e.body, ...contact, message: msg, signature });
      }
    } catch (err) {
      out = { status: 0, reply: { message: String(err.message ?? err) } };
    }
    // The record keeps the outcome only: no signature, no contact details.
    const record = { at: new Date().toISOString(), id, status: out.status, entryId: out.reply?.id ?? null, message: out.reply?.message ?? null,
      listed: id === "list" && Array.isArray(out.reply) ? out.reply.map((x) => ({ id: x.id, track: x.track, item: x.itemKey ?? x.registrationId ?? null })) : undefined };
    appendFileSync(RESULTS, `${JSON.stringify(record)}\n`);
    console.log(record.at, id, out.status);
    reply(200, "application/json", JSON.stringify(out));
  });
});
server.listen(PORT, "127.0.0.1", () => console.log(`open http://127.0.0.1:${PORT} in the browser that has the wallet; results: ${RESULTS}`));
