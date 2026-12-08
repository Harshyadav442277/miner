import { test } from "node:test";
import assert from "node:assert/strict";
import { chat, chatSystem } from "../src/genai";
import { fitMessage } from "../src/chat-guard";
import { titledWork, writtenIn } from "../src/chat-read";
import { resetPhraseState } from "../src/llm";

// Production 2026-12-08 (docs/evidence/four-routes-2026-12-08): a question in the middle of a long message was answered "No question
// was asked" (G462); a Spanish and a Hindi question were answered in English and a plot was invented for a novel nobody wrote (G463).

const NOW = new Date("2026-12-08T06:00:00Z");
const FILLER = "This is background about our office relocation project and it states nothing else. ";
const LONG = `${FILLER.repeat(100)}By the way, what is the boiling point of ethanol at sea level? ${FILLER.repeat(100)}`;

async function withModel(reply: string, run: (sent: Array<{ role: string; content: string }>) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  const sent: Array<{ role: string; content: string }> = [];
  process.env.GROQ_API_KEY = "test";
  resetPhraseState();
  globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => {
    if (init?.body) sent.push(...(JSON.parse(init.body) as { messages: Array<{ role: string; content: string }> }).messages);
    return Response.json({ choices: [{ message: { content: reply }, finish_reason: "stop" }] });
  }) as typeof globalThis.fetch;
  try { await run(sent); } finally { globalThis.fetch = real; delete process.env.GROQ_API_KEY; resetPhraseState(); }
}

const said = (s: string): string => JSON.stringify({ brief: s, reply: s, verdict: null });

test("a question in the left-out middle of a long message still reaches the model, and the reply says text was skipped", async () => {
  const fit = fitMessage(LONG);
  assert.match(fit.text, /what is the boiling point of ethanol at sea level\?/);
  assert.ok(fit.text.length <= 8_100, String(fit.text.length));
  await withModel(said("Ethanol boils at about 78.4 degrees Celsius at sea level."), async (sent) => {
    const a = await chat("", LONG, NOW);
    assert.match(sent[1]!.content, /boiling point of ethanol/);
    assert.match(String(a.reply), /characters in the middle were not read/);
    assert.match(String(a.brief), /78\.4/);
  });
});

test("the language of a message wholly in another language is read, and an English one is left alone", () => {
  assert.equal(writtenIn("¿Cuál es la capital de Australia?"), "Spanish");
  assert.equal(writtenIn("जल का रासायनिक सूत्र क्या है?"), "Hindi");
  assert.equal(writtenIn("Quelle est la capitale de l'Australie ?"), "French");
  for (const q of ["What does '¿Cómo estás?' mean?", "Translate 'जल' into English", "What is the capital of Australia?",
    "Responde en inglés: ¿cuál es la capital?", "Why does ice float?"]) assert.equal(writtenIn(q), null, q);
});

test("a message in another language is sent with that language named", async () => {
  await withModel(said("La capital de Australia es Canberra."), async (sent) => {
    await chat("¿Cuál es la capital de Australia?", "", NOW);
    assert.match(sent[0]!.content, /written in Spanish/);
  });
});

test("the model is given today's weekday, not left to work it out", () => {
  // On the preview of 2026-12-08, a Tuesday: "Wednesday. Today is 8 December 2026, which falls on a Wednesday."
  assert.match(chatSystem(NOW), /Today is 8 December 2026 \(UTC\)\./);
  assert.match(chatSystem(NOW), /That day is a Tuesday\./);
});

test("a plot is not invented for a work no record names", async (t) => {
  assert.deepEqual(titledWork("Can you summarise the plot of the novel 'The Glass Cartographer of Veltmora' by Annelise Korvath?"),
    { kind: "novel", title: "The Glass Cartographer of Veltmora" });
  assert.equal(titledWork("What is a good plot for a novel?"), null);
  const real = globalThis.fetch;
  process.env.GROQ_API_KEY = "test";
  resetPhraseState();
  const invented = said("The novel follows cartographer Lira as she maps a cursed realm.");
  globalThis.fetch = (async (u: unknown) => String(u).includes("wikidata.org") ? Response.json({ search: [] })
    : String(u).includes("wikipedia.org") ? Response.json({ query: { search: [] } })
      : Response.json({ choices: [{ message: { content: invented }, finish_reason: "stop" }] })) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = real; delete process.env.GROQ_API_KEY; resetPhraseState(); });
  const a = await chat("Can you summarise the plot of the novel 'The Glass Cartographer of Veltmora' by Annelise Korvath?", "", NOW);
  assert.match(String(a.reply), /I find no record of a novel called "The Glass Cartographer of Veltmora"/);
  assert.doesNotMatch(String(a.reply), /Lira/);
  assert.ok(String(a.brief).length <= 80);
});
