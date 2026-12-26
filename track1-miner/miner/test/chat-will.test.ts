import { test } from "node:test";
import assert from "node:assert/strict";
import { chat } from "../src/genai";
import { resetPhraseState } from "../src/llm";

// "Will X happen?" with every model on 429, as on 20 December 2026 (8 of 8 routed chat messages came back as outages).
const NOW = new Date("2026-12-26T00:00:00Z");
const TRIAL = { hasResults: false, protocolSection: { identificationModule: { nctId: "NCT05736731", briefTitle: "A Study of A2B530 in Solid Tumors" }, statusModule: { overallStatus: "COMPLETED", primaryCompletionDateStruct: { date: "2025-04-14", type: "ACTUAL" } },
  sponsorCollaboratorsModule: { leadSponsor: { name: "A2 Biotherapeutics Inc." } }, designModule: { phases: ["PHASE1", "PHASE2"] } } };
const STORY = { title: "Dutch court orders Meta to halt glasses sales; Meta to appeal ban", url: "https://www.reuters.com/x", points: 5, created_at: new Date(Date.now() - 86_400_000).toISOString() };

async function withoutModel(run: (sent: string[]) => Promise<void>, model = 429): Promise<void> {
  const real = globalThis.fetch;
  const sent: string[] = [];
  process.env.GROQ_API_KEY = "test-key";
  resetPhraseState();
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    const u = new URL(String(url));
    if (u.hostname === "api.groq.com") { sent.push(String(init?.body)); return new Response("{}", { status: model }); }
    if (u.hostname === "clinicaltrials.gov") return Response.json({ totalCount: 1, studies: [TRIAL] });
    if (u.hostname === "hn.algolia.com") return Response.json({ hits: /Meta/.test(u.search) ? [STORY] : [] });
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  try { await run(sent); } finally { globalThis.fetch = real; delete process.env.GROQ_API_KEY; resetPhraseState(); }
}

test("a trial's record is given to the model, and answers when none does", async () => {
  await withoutModel(async (sent) => {
    const r = await chat("Will A2 Biotherapeutics' A2B530 trial succeed?", "", NOW);
    assert.equal(r.error, undefined);
    assert.match(String(r.reply), /^Uncertain\. A2 Biotherapeutics Inc's phase 1\/2 trial NCT05736731 is completed, with primary completion reached in April 2025, and no results are posted\. No language model was available, so no forecast is made\./);
    assert.ok(String(r.brief).length <= 80, String(r.brief));
    assert.ok(sent.length && sent.every((b) => /register_fact.*NCT05736731/.test(b)), "the model sees the record too");
  });
});

test("a recent report is named with no forecast; with nothing found the outage is still one", async () => {
  await withoutModel(async () => {
    const r = await chat("Will Meta appeal the glasses ban?", "", NOW);
    assert.match(String(r.reply), /^Uncertain\. The most recent report found on this is "Dutch court orders Meta .*" \(reuters\.com, /);
    assert.deepEqual(r.sources, ["https://www.reuters.com/x"]);
    const none = await chat("Will TinyRink Ice Hockey gain widespread adoption?", "", NOW);
    assert.equal(none.error, "upstream_unavailable");
    assert.equal(none.reply, null);
  });
});
