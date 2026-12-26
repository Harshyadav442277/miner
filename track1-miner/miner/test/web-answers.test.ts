/** Web search as asked of production on 2026-12-09 (build 68a1f8ee). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DANGLING } from "../src/clause";
import { sentenceBrief } from "../src/intent-fields";
import { headlineSentence, webSearch } from "../src/websearch";
import { laureatesOf, nobelAsked, nobelLaureates } from "../src/nobel";
import { opening } from "../src/genai";
import { chatOpening } from "../src/chat-guard";

test("a brief never ends on a possessive", () => {
  // Production brief: "Andrea Kimi Antonelli won the 2026 Formula One World Championship drivers'." (G484).
  const f1 = "Andrea Kimi Antonelli won the 2026 Formula One World Championship drivers' title, which ended on 2026-12-06, as Wikidata records it.";
  assert.doesNotMatch(sentenceBrief(f1), /['’]\.?$|['’]s\.?$/);
  assert.equal(sentenceBrief(f1), "Andrea Kimi Antonelli won the 2026 Formula One World Championship.");
  for (const end of ["the drivers'", "the players’"]) assert.match(`won ${end}`, DANGLING, end);
  // A quoted title is not a possessive, and a singular possessive can end a name ("Early Alzheimer's").
  for (const end of ["the novel 'Dune'", "Sinner", "Early Alzheimer's", "McDonald's"]) assert.doesNotMatch(`won ${end}`, DANGLING, end);
});

test("a model sentence about what the headlines cover is no answer, and is not cut into a fragment", () => {
  // Production leads: "On the 2026 Super Bowl but do not state the winner.", "On the 2026 Nobel Prize in Physics and a lecture by
  // Francis Halzen.", "Who earned the most prize money at the 2026 Tour de France." The model wrote "Headlines report on ..." and the
  // preamble was cut off, leaving the rest as the answer.
  for (const raw of ["Headlines report on the 2026 Super Bowl but do not state the winner.",
    "The headlines report on the 2026 Nobel Prize in Physics and a lecture by Francis Halzen.",
    "Reports cover who earned the most prize money at the 2026 Tour de France.",
    "The reports discuss whether the Bank of England will cut rates.",
    "Coverage focuses on the 2026 Nobel Prize in Chemistry."]) {
    assert.equal(headlineSentence(raw), null, raw);
  }
  // A reported clause is still the answer, with the preamble removed.
  assert.equal(headlineSentence("Headlines report that Jannik Sinner won the 2026 Wimbledon title."), "Jannik Sinner won the 2026 Wimbledon title.");
  assert.equal(headlineSentence("Reports say the Fed held rates at 3.75-4.00%."), "The Fed held rates at 3.75-4.00%.");
});

const row = (q: string, name: string, year: number) => ({ p: { value: `http://www.wikidata.org/entity/${q}` }, pLabel: { value: name }, t: { value: `${year}-01-01T00:00:00Z` } });

test("a Nobel question is read for its prize and year, and nothing else is", () => {
  assert.deepEqual(nobelAsked("Who won the 2026 Nobel Prize in Physics?"), { item: "Q38104", prize: "Nobel Prize in Physics", year: 2026 });
  assert.deepEqual(nobelAsked("Who got this year's Nobel prize for medicine?", new Date("2026-03-01T00:00Z")), { item: "Q80061", prize: "Nobel Prize in Physiology or Medicine", year: 2026 });
  assert.equal(nobelAsked("2026 Nobel economics laureates")?.item, "Q47170");
  assert.equal(nobelAsked("Who won the Nobel Peace Prize in 2025?")?.year, 2025);
  assert.equal(nobelAsked("Who are the most recent Nobel laureates in chemistry?")?.item, "Q44585");
  // Other questions about laureates: the latest laureates would answer each of them wrongly.
  for (const q of ["Has Elon Musk won the Nobel Prize in Physics?", "Who won the 2026 Super Bowl?", "Who won the Nobel prizes in physics and chemistry?",
    "Who won the 2026 Nobel Prize?", "Who was the first woman to win the Nobel Prize in Physics?", "Who won the first Nobel Peace Prize?",
    "Who has won the most Nobel Prizes in Chemistry?", "What did Nobel laureate Paul Krugman say about the economy?",
    "Which Nobel laureate in physics died this week?", "Who won the Nobel Prize in Physics?", "Nobel Peace Prize winners between 2010 and 2020",
    "Who was the youngest Nobel Peace Prize winner?"]) assert.equal(nobelAsked(q), null, q);
});

test("the laureates of the year asked, or of the latest year; none when one has no name", () => {
  const rows = [row("Q1", "Kensō Soai", 2026), row("Q2", "Henri B. Kagan", 2026), row("Q3", "Omar M. Yaghi", 2025)];
  assert.deepEqual(laureatesOf({ item: "Q44585", prize: "Nobel Prize in Chemistry", year: null }, rows)?.names, ["Kensō Soai", "Henri B. Kagan"]);
  assert.deepEqual(laureatesOf({ item: "Q44585", prize: "Nobel Prize in Chemistry", year: 2025 }, rows)?.names, ["Omar M. Yaghi"]);
  assert.equal(laureatesOf({ item: "Q44585", prize: "Nobel Prize in Chemistry", year: 2024 }, rows), null);
  assert.equal(laureatesOf({ item: "Q80061", prize: "x", year: 2026 }, [row("Q9", "Georg Nagel", 2026), row("Q935993", "Q935993", 2026)]), null);
});

test("a Nobel winner question is answered with the laureates' names, not a headline about the prize", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u instanceof Request ? u.url : u);
    if (url.startsWith("https://query.wikidata.org/sparql")) {
      assert.match(decodeURIComponent(url), /wd:Q38104/);
      return new Response(JSON.stringify({ results: { bindings: [row("Q20942818", "Francis Halzen", 2026)] } }), { status: 200 });
    }
    return new Response("", { status: 503 });
  }) as typeof globalThis.fetch;
  try {
    const r = await webSearch("Who won the 2026 Nobel Prize in Physics?");
    assert.equal(r.verdict, "answered");
    assert.match(r.reason, /^Francis Halzen won the 2026 Nobel Prize in Physics, as Wikidata records it\./);
    assert.deepEqual(r.sources, ["https://www.wikidata.org/entity/Q20942818"]);
  } finally {
    globalThis.fetch = real;
  }
});

test("the 2026 Nobel laureates in physics and chemistry (live)", async () => {
  assert.deepEqual((await nobelLaureates("Who won the 2026 Nobel Prize in Physics?"))?.names, ["Francis Halzen"]);
  assert.deepEqual((await nobelLaureates("Who won the 2026 Nobel Prize in Chemistry?"))?.names.sort(), ["Henri B. Kagan", "Kensō Soai"]);
});

test("a first sentence does not end at an initial or an honorific", () => {
  // Served locally 2026-12-09: the Chemistry brief was "Kensō Soai and Henri B." (G484: a chat brief ended at "Mr.").
  for (const split of [opening, chatOpening]) {
    assert.equal(split("Kensō Soai and Henri B. Kagan won the 2026 Nobel Prize in Chemistry, as Wikidata records it. Source: x"),
      "Kensō Soai and Henri B. Kagan won the 2026 Nobel Prize in Chemistry, as Wikidata records it.");
    assert.equal(split("Mr. Darcy proposes to Elizabeth Bennet. She refuses."), "Mr. Darcy proposes to Elizabeth Bennet.");
    assert.equal(split("The correct answer is B. The others are wrong."), "The correct answer is B.");
  }
});
