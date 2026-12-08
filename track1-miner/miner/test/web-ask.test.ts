/** Web search as asked of production on 2026-12-08 (docs/evidence/websearch-price-2026-12-08/). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { releaseProduct, releaseDateAsked, currentFactSourced } from "../src/currentfacts";
import { isQuotePage, searchQuestion, trimUnanswered } from "../src/web-ask";
import { webBrief } from "../src/answer-brief";
import { headlineSentence } from "../src/websearch";
import { groqReply, withGroqKey } from "./groq-fixtures";

test("a topic is not glued onto a question that names its own subject", () => {
  // Production: with topic "programming" the Python version question was answered with a headline about an accounting system.
  for (const [q, t] of [["What is the latest stable version of Python?", "programming"], ["Who is the prime minister of the United Kingdom?", "UK politics"],
    ["Who is the CEO of OpenAI?", "artificial intelligence"], ["latest news on the Fed this week", "economy"], ["What is the capital of Australia?", "geography"]]) {
    assert.equal(searchQuestion(q!, t!), q);
  }
});

test("a topic is added when the question points at it or names nothing", () => {
  for (const [q, t] of [["What is the latest news?", "OpenAI"], ["Who is the CEO?", "Nvidia"], ["Any updates on this?", "MK-2870"],
    ["What is its current price?", "Bitcoin"], ["latest developments", "James Webb"]]) {
    assert.equal(searchQuestion(q!, t!), `${q} ${t}`);
  }
  assert.equal(searchQuestion("", "OpenAI"), "OpenAI");
  assert.equal(searchQuestion("Is OpenAI being sued?", "OpenAI"), "Is OpenAI being sued?");
});

test("LTS is not part of the product's name", () => {
  assert.equal(releaseProduct("What is the latest version of Node.js LTS?"), "Node.js");
  assert.equal(releaseProduct("What is the latest LTS version of Node.js?"), "Node.js");
});

test("a named version's release date is read from the release record", () => {
  assert.deepEqual(releaseDateAsked("When was Python 3.14 released?"), { product: "Python", version: "3.14" });
  assert.deepEqual(releaseDateAsked("What is the release date of Ubuntu 26.04?"), { product: "Ubuntu", version: "26.04" });
  assert.equal(releaseDateAsked("When was the iPhone released?"), null);
});

test("an endoflife answer carries the page it was read from", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) => (String(u) === "https://endoflife.date/api/python.json"
    ? new Response(JSON.stringify([{ cycle: "3.14", releaseDate: "2025-10-07", latest: "3.14.8", latestReleaseDate: "2026-10-01" }]))
    : new Response("{}", { status: 404 }))) as typeof fetch;
  try {
    const latest = await currentFactSourced("What is the latest stable version of Python?");
    assert.equal(latest?.url, "https://endoflife.date/python");
    const dated = await currentFactSourced("When was Python 3.14 released?");
    assert.equal(dated?.text, "Python 3.14 was first released on 7 October 2025. Source: endoflife.date.");
    assert.equal(dated?.url, "https://endoflife.date/python");
    assert.equal(await currentFactSourced("When was Python 2.99 released?"), null, "a version the record lacks is not dated");
  } finally {
    globalThis.fetch = real;
  }
});

test("a model sentence from memory never reports that something has not happened", async () => {
  // Production: "The latest ECB decision has not been reported yet."
  const real = globalThis.fetch;
  const say = (brief: string, basis: string) => { globalThis.fetch = (async () => groqReply(JSON.stringify({ brief, basis }))) as typeof fetch; };
  try {
    for (const brief of ["The latest ECB decision has not been reported yet.", "No merger announcement has been reported yet."]) {
      say(brief, "knowledge");
      assert.equal(await withGroqKey(() => webBrief("q", "")), null, brief);
    }
    say("FDA approval for MK-2870 has not been reported yet.", "knowledge");
    assert.ok(await withGroqKey(() => webBrief("Will MK-2870 receive FDA approval?", "")), "for a 'Will…' question it is the answer to the question");
    say("The ECB has not announced a change to its rates.", "found");
    assert.ok(await withGroqKey(() => webBrief("q", "found text")), "what the search found may say so");
    say("Canberra is the capital of Australia.", "knowledge");
    assert.ok(await withGroqKey(() => webBrief("q", "")));
  } finally {
    globalThis.fetch = real;
  }
});

test("a stock quote page is not a report, unless a quote was asked for", () => {
  assert.ok(isQuotePage("Shopify Inc. (307.DE) Stock Price, News, Quote & History", "recent Shopify news"));
  assert.ok(!isQuotePage("Shopify stock price jumps after earnings", "recent Shopify news"));
  assert.ok(!isQuotePage("Shopify Inc. (SHOP) Stock Price, News, Quote & History", "Shopify stock quote"));
});

test("'They report that' is a preamble, not part of the answer", () => {
  assert.equal(headlineSentence("They report that MK-2870 is being explored for cervical cancer."), "MK-2870 is being explored for cervical cancer.");
});

test("a model sentence loses its remark about what the headlines lack", () => {
  assert.equal(trimUnanswered("Node.js has warned of vulnerabilities in 22.x and 24.x, but do not specify which is the latest LTS release."),
    "Node.js has warned of vulnerabilities in 22.x and 24.x.");
  assert.equal(trimUnanswered("The prize was awarded for quantum circuits, but they do not name the specific winners."), "The prize was awarded for quantum circuits.");
  assert.equal(trimUnanswered("Apple has not said when, but analysts do not expect it this year."), "Apple has not said when, but analysts do not expect it this year.");
});
