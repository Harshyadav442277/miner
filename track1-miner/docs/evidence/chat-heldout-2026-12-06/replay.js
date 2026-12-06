// Offline replay: each baseline reply (served by miner-cds0v4b5f) is handed back as the "model's" JSON to the NEW chat() with the
// model and every other network call stubbed, so only the model-free guards act. This is NOT a post-fix run (a different model reply
// could come back) and proves nothing about retrieval or prompt changes; it shows what the guards do to the replies already seen.
// node replay.js <replica-dist-test-dir> <cases.json> <run-baseline.json> <out.json>
const fs = require("fs");
const [dist, casesPath, runPath, out] = process.argv.slice(2);
const { chat } = require(`${dist}/src/genai.js`);
const { resetPhraseState } = require(`${dist}/src/llm.js`);
const cases = new Map(JSON.parse(fs.readFileSync(casesPath, "utf8")).cases.map((c) => [c.id, c]));
const run = JSON.parse(fs.readFileSync(runPath, "utf8"));
const text = (c) => (c.message !== undefined ? c.message : c.parts.map((p) => (p.repeat ? p.text.repeat(p.repeat) : p.text)).join(""));
const lead = (s) => /^\W*(Likely|Unlikely|Uncertain)\b/i.exec(s || "")?.[1];
(async () => {
  const rows = [];
  for (const r of run.results) {
    const c = cases.get(r.id);
    const b = r.body || {};
    if (!b.reply) { rows.push({ id: r.id, category: r.category, skipped: b.error || "no reply" }); continue; }
    process.env.GROQ_API_KEY = "replay-key";
    resetPhraseState();
    const calls = [];
    globalThis.fetch = async (url, init) => {
      if (!String(url).includes("api.groq.com")) throw new Error("network stubbed");
      const body = JSON.parse(init.body);
      calls.push(body.messages[0].content.slice(0, 40));
      const sys = body.messages[0].content;
      if (sys.startsWith("The assistant declined") || sys.startsWith("Rewrite the answer")) return new Response(JSON.stringify({ choices: [{ message: { content: "" } }] }), { status: 200 });
      const verdict = lead(b.reply) && /^(Likely|Unlikely|Uncertain)$/.test(b.verdict || "") ? b.verdict : null;
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ brief: b.brief, reply: b.reply, verdict }) } }] }), { status: 200 });
    };
    const a = await chat(text(c), "", new Date("2026-12-06T13:40:00Z"));
    rows.push({ id: r.id, category: r.category, before: { brief: b.brief, verdict: b.verdict ?? null, confidence: b.confidence, reply: b.reply.slice(0, 300) },
      after: { brief: a.brief, verdict: a.verdict ?? null, confidence: a.confidence, reply: String(a.reply).slice(0, 300), input_truncated: a.input_truncated, error: a.error }, model_calls: calls.length,
      changed: a.reply !== b.reply || a.brief !== b.brief || (a.verdict ?? null) !== (b.verdict ?? null) });
  }
  fs.writeFileSync(out, JSON.stringify({ note: "offline replay of baseline replies through the guards of the new chat(); not a post-fix run", rows }, null, 1));
  console.log(rows.filter((x) => x.changed).length, "of", rows.length, "rows changed");
  process.exit(0);
})();
