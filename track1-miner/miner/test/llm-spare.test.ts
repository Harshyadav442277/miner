import { test } from "node:test";
import assert from "node:assert/strict";
import { phrase, resetPhraseState } from "../src/llm";

type Sent = { url: string; auth: string; body: Record<string, unknown> };

/** Groq answers `groq`; Cloudflare answers with text. Returns every call made. */
async function run(groq: () => Response, req: { polish?: boolean }, spare: boolean): Promise<{ out: string | null; sent: Sent[]; via?: string }> {
  const real = globalThis.fetch;
  const sent: Sent[] = [];
  process.env.GROQ_API_KEY = "groq-test";
  if (spare) { process.env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32); process.env.CLOUDFLARE_AI_TOKEN = "cf-test"; }
  resetPhraseState();
  globalThis.fetch = (async (url: string, init: { body: string; headers: Record<string, string> }) => {
    sent.push({ url: String(url), auth: init.headers.authorization!, body: JSON.parse(init.body) as Record<string, unknown> });
    return String(url).includes("api.groq.com") ? groq() : Response.json({ choices: [{ message: { content: "Bonjour." } }] });
  }) as unknown as typeof fetch;
  const report: { via?: string } = {};
  try { return { out: await phrase({ system: "s", user: "u", report, ...req }), sent, via: report.via }; }
  finally {
    globalThis.fetch = real;
    delete process.env.GROQ_API_KEY; delete process.env.CLOUDFLARE_ACCOUNT_ID; delete process.env.CLOUDFLARE_AI_TOKEN;
    resetPhraseState();
  }
}
const spent = (): Response => new Response("{}", { status: 429, headers: { "retry-after": "600" } });

test("Cloudflare answers when every Groq model is out of quota, with its own key and no Groq-only fields", async () => {
  const { out, sent, via } = await run(spent, {}, true);
  assert.equal(out, "Bonjour.");
  assert.equal(via, "@cf/google/gemma-4-26b-a4b-it");
  const last = sent.at(-1)!;
  assert.equal(last.url, `https://api.cloudflare.com/client/v4/accounts/${"a".repeat(32)}/ai/v1/chat/completions`);
  assert.equal(last.auth, "Bearer cf-test");
  assert.equal("reasoning_effort" in last.body || "response_format" in last.body, false);
  assert.ok(sent.slice(0, -1).every((s) => s.url.includes("api.groq.com") && s.auth === "Bearer groq-test"));
});

test("Cloudflare is not asked while Groq answers, for a polishing call, or without its token", async () => {
  const ok = await run(() => Response.json({ choices: [{ message: { content: "Salut." } }] }), {}, true);
  assert.equal(ok.out, "Salut.");
  assert.equal(ok.sent.length, 1);
  assert.equal((await run(spent, { polish: true }, true)).out, null);
  const none = await run(spent, {}, false);
  assert.equal(none.out, null);
  assert.ok(none.sent.every((s) => s.url.includes("api.groq.com")));
});
