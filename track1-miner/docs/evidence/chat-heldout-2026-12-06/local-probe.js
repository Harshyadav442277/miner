// No-model paths of /chat through the real handler (local server, no GROQ_API_KEY): clarification, whitespace, 9 KB paste.
const base = "http://localhost:8187";
const parts = "The harbour town kept its ledgers in order and its lamps lit at dusk. ".repeat(130) + "Question: what is 12 plus 30?";
const cases = [["clarify", "How long does it take?"], ["clarify-office", "Who is the president?"], ["whitespace", "   "], ["long9k", parts]];
(async () => {
  for (const [id, m] of cases) {
    const u = new URL("/chat", base);
    u.searchParams.set("message", m);
    const r = await fetch(u);
    const b = await r.json();
    console.log(id, r.status, JSON.stringify({ keys: Object.keys(b), reply: String(b.reply).slice(0, 90), brief: b.brief, verdict: b.verdict, confidence: b.confidence, error: b.error, receipt: !!b.receipt, licensing: b.licensing, input_truncated: b.input_truncated, omitted_chars: b.omitted_chars }));
  }
  process.exit(0);
})();
