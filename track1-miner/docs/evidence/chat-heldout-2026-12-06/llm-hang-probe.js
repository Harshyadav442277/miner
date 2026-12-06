setInterval(() => {}, 1000);
// Does phrase() try a second model when the first one hangs? (a stalled upstream, not a 429)
process.env.GROQ_API_KEY = "test-key";
const llm = require("./track1-miner/miner/dist-test/src/llm.js");
const calls = [];
globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
  const body = JSON.parse(init.body);
  calls.push({ model: body.model, at: Date.now() - t0 });
  if (calls.length >= 2) return resolve(new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"ok"}' } }] }), { status: 200 }));
  init.signal.addEventListener("abort", () => reject(new Error("aborted")));
});
const t0 = Date.now();
llm.resetPhraseState();
llm.phrase({ system: "s", user: "u", maxTokens: 100, long: true, json: true, deadlineMs: 10_000, clean: (r) => r }).then((r) => {
  console.log(JSON.stringify({ result: r, ms: Date.now() - t0, calls }));
});
