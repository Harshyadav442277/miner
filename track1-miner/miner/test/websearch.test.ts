import { test } from "node:test";
import assert from "node:assert/strict";
import {
  acceptBackground, bestPassage, citedUrls, clipTitle, codeTokens, isForwardLooking, misroute, namesCode, officialDocument, officialDocumentUrl, timeless, webSearch,
} from "../src/websearch";
import { openGate } from "./licence-fixtures";

// These tests cover the Google News code, kept behind its licence gate (GAPS G230).
openGate("google-news");

test("misroutes are named, and ordinary questions are not", () => {
  assert.match(misroute("Verify the SSL/TLS certificate of the domain www.google.com: is it valid?") ?? "", /SSL_VERIFICATION/);
  assert.match(misroute("Search the scholarly literature for research on: AI") ?? "", /ACADEMIC_SEARCH/);
  assert.match(misroute("Find peer-reviewed papers on CRISPR") ?? "", /ACADEMIC_SEARCH/);
  assert.match(misroute("details of CVE-2024-3094") ?? "", /CVE_LOOKUP/);
  assert.equal(misroute("Will OpenAI face legal action?"), null);
  assert.equal(misroute("What's the latest news on the Fed's interest rate decision?"), null);
  // The canonical "Not" example is static knowledge; a current question of the same shape is not.
  assert.match(misroute("Explain what an interest rate is.") ?? "", /CHAT_COMPLETION/);
  assert.match(misroute("What is a stablecoin?") ?? "", /CHAT_COMPLETION/);
  assert.equal(misroute("What is the current Fed interest rate?"), null);
  assert.equal(misroute("Explain the latest news on the Fed's rate decision"), null);
  assert.equal(misroute("Who is the current Secretary-General of the United Nations?"), null);
});

test("a news outage with Wikipedia up is an outage, never an absence in both", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes("news.google.com")) throw new Error("news down");
    // Wikipedia answers, with an article that is not about the entity.
    return new Response(JSON.stringify({ title: "Secretary (title)", extract: "Secretary is a title often used in organizations." }), { status: 200 });
  }) as unknown as typeof globalThis.fetch;
  try {
    const r = await webSearch("Who is the current Secretary-General of the United Nations?");
    assert.equal(r.verdict, "unknown");
    assert.equal(r.error, "upstream_unavailable");
    assert.doesNotMatch(r.reason, /found in Google News or Wikipedia|absence/);
  } finally {
    globalThis.fetch = original;
  }
});

test("forward-looking questions are recognised", () => {
  assert.equal(isForwardLooking("Will MK-2870 receive FDA approval?"), true);
  assert.equal(isForwardLooking("Is Sony going to lose the lawsuit?"), true);
  assert.equal(isForwardLooking("What's the latest news on the Fed?"), false);
  assert.equal(isForwardLooking("Who will win?"), false);
});

test("product and trial codes are read, and ordinary words are not", () => {
  assert.deepEqual(codeTokens("Will AbbVie's ABBV-706 succeed in Phase 3?"), ["ABBV-706"]);
  assert.deepEqual(codeTokens("Will Sanofi's SAR441566 enter Phase 3 trials?"), ["SAR441566"]);
  assert.deepEqual(codeTokens("Will MK-2870-032 complete Phase 3 trials?"), ["MK-2870-032"]);
  assert.deepEqual(codeTokens("Will Ravulizumab get Chinese approval?"), []);
  assert.deepEqual(codeTokens("Phase 3 in 2026"), []);
});

test("a headline must name the code the question names", () => {
  assert.equal(namesCode("Merck's MK 2870 wins approval", ["MK-2870"]), true);
  assert.equal(namesCode("AbbVie reports positive etentamig results", ["ABBV-706"]), false);
  assert.equal(namesCode("anything at all", []), true);
});

test("encyclopedia background must be about the entity as a proper noun", () => {
  assert.equal(acceptBackground("Apple", "Apple", "Wikipedia: An apple is the round, edible fruit of an apple tree."), null);
  assert.equal(acceptBackground("Secretary-General", "Secretary (title)", "Wikipedia: Secretary is a title."), null);
  assert.match(
    acceptBackground("Ravulizumab", "Ravulizumab", "Wikipedia: Ravulizumab, sold under the brand name Ultomiris, is an antibody.") ?? "",
    /^Ravulizumab, sold under/,
  );
});

test("a long headline is clipped at a word boundary", () => {
  const long = Array.from({ length: 30 }, (_, i) => `w${i}`).join(" ");
  assert.equal(clipTitle(long).split(" ").length, 18);
  assert.match(clipTitle(long), /…$/);
  assert.equal(clipTitle("short headline"), "short headline");
});

test("technical documentation uses an allowlisted official source and extracts a relevant passage", async () => {
  assert.equal(officialDocumentUrl("How does Python asyncio.TaskGroup cancel child tasks?" )?.url, "https://docs.python.org/3/library/asyncio-task.html#task-groups");
  assert.equal(officialDocumentUrl("Read https://evil.example/taskgroup"), null);
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    assert.match(String(input), /^https:\/\/docs\.python\.org\//);
    return new Response("<html><body><p>Task groups combine a task creation API with a reliable way to wait for all tasks to finish.</p><p>Unrelated paragraph.</p></body></html>", { status: 200 });
  }) as unknown as typeof globalThis.fetch;
  try {
    const r = await officialDocument("How does Python asyncio.TaskGroup cancel child tasks?");
    assert.equal(r?.title, "Python asyncio Task Groups documentation");
    assert.match(r?.excerpt ?? "", /Task groups combine/);
  } finally {
    globalThis.fetch = original;
  }
});

test("an empty question and a misroute never reach the network", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error("must not be called"); }) as unknown as typeof globalThis.fetch;
  try {
    assert.equal((await webSearch("")).error, "no_query");
    const tls = await webSearch("Verify the SSL/TLS certificate of the domain www.google.com");
    assert.equal(tls.verdict, "out_of_scope");
    assert.match(tls.reason, /no search was run/);
  } finally {
    globalThis.fetch = original;
  }
});

test("both sources down is an outage, not an absence", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error("network down"); }) as unknown as typeof globalThis.fetch;
  try {
    const r = await webSearch("Will OpenAI face legal action?");
    assert.equal(r.verdict, "unknown");
    assert.equal(r.error, "upstream_unavailable");
    assert.match(r.reason, /data outage/);
  } finally {
    globalThis.fetch = original;
  }
});

test("the canonical example is answered from dated, attributed reports (live)", async () => {
  const r = await webSearch("What's the latest news on the Fed's interest rate decision?");
  if (r.verdict === "unknown") return;
  assert.equal(r.verdict, "answered");
  assert.match(r.reason, /^The most relevant current reports? (?:is|are) "/);
  assert.match(r.reason, /\(\S[^)]*, \d{1,2} \w+ \d{4}\)/);
  assert.match(r.reason, /Fed/i);
});

test("a forward-looking answer says it is not a prediction (live)", async () => {
  const r = await webSearch("Will OpenAI face legal action?");
  if (r.verdict === "unknown") return;
  assert.match(r.reason, /coverage, not a prediction/);
});

test("a timeless encyclopaedic question is not a news search (2026-10-21)", () => {
  // "What is the capital of Australia?" was answered with two Commonwealth Bank headlines.
  assert.equal(timeless("What is the capital of Australia?"), true);
  assert.equal(timeless("Who wrote Pride and Prejudice?"), true);
  for (const q of ["Will Ivonescimab receive FDA approval?", "What is the latest news on the Fed?", "What is the Bitcoin price today?", "Who won the 2026 election?"]) {
    assert.equal(timeless(q), false, q);
  }
});

test("a news answer leads with a direct sentence from the titles and lists the article URLs", async () => {
  const original = globalThis.fetch;
  const recent = new Date(Date.now() - 86_400_000).toUTCString();
  const rss = `<rss><channel>
    <item><title>Fed holds interest rates steady at 3.5% - Reuters</title><link>https://news.google.com/rss/articles/AAA?oc=5</link><pubDate>${recent}</pubDate></item>
    <item><title>Fed rate decision: Powell signals patience - CNBC</title><link>https://news.google.com/rss/articles/BBB?oc=5</link><pubDate>${recent}</pubDate></item>
  </channel></rss>`;
  let model: string | null = "The Fed held interest rates steady at 3.5%, and Powell signalled patience.";
  let groqBody = "";
  let calls = 0;
  globalThis.fetch = (async (input: string | URL | Request, init?: { body?: string }) => {
    const url = String(input);
    if (url.includes("news.google.com")) return new Response(rss, { status: 200 });
    if (url.includes("api.groq.com")) {
      calls++;
      groqBody = String(init?.body ?? "");
      return model === null ? new Response("{}", { status: 429 })
        : new Response(JSON.stringify({ choices: [{ message: { content: model } }] }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof globalThis.fetch;
  process.env.GROQ_API_KEY = "test-key";
  const { resetPhraseState } = await import("../src/llm");
  resetPhraseState();
  try {
    const r = await webSearch("What's the latest news on the Fed's interest rate decision?");
    assert.equal(r.verdict, "answered");
    assert.match(r.reason, /^The Fed held interest rates steady at 3\.5%, and Powell signalled patience\. The most relevant current reports are "/);
    assert.deepEqual(r.sources, ["https://news.google.com/rss/articles/AAA?oc=5", "https://news.google.com/rss/articles/BBB?oc=5"]);
    assert.equal(r.articles[0]!.url, "https://news.google.com/rss/articles/AAA?oc=5");
    assert.match(groqBody, /Fed holds interest rates steady/, "the model is given the titles");
    assert.equal(calls, 1, "one model call for the same headlines");
    model = "The Fed raised interest rates to 7.5%.";
    resetPhraseState();
    const wrong = await webSearch("What's the latest news on the Fed's interest rate decision?");
    assert.doesNotMatch(wrong.reason, /7\.5%/);
    assert.equal(wrong.direct_answer, null);
    // No model answer: the dated digest sentence leads, as before.
    model = null;
    resetPhraseState();
    const d = await webSearch("What's the latest news on the Fed's interest rate decision?");
    assert.match(d.reason, /^"Fed holds interest rates steady at 3\.5%" \(Reuters, .* are the most relevant current reports\./);
    assert.equal(d.sources.length, 2);
  } finally {
    globalThis.fetch = original;
    delete process.env.GROQ_API_KEY;
    resetPhraseState();
  }
});

test("a headline answer keeps the answer behind a 'the headlines report' preamble, with plain hyphens", async () => {
  const { headlineSentence } = await import("../src/websearch");
  assert.equal(headlineSentence("The headlines report that the Fed is expected to hold rates in December."),
    "The Fed is expected to hold rates in December.");
  assert.equal(headlineSentence("Tesla shares fell after Musk\u2011backed candidates lost"), "Tesla shares fell after Musk-backed candidates lost.");
  assert.equal(headlineSentence("Too short."), null);
  assert.equal(headlineSentence("I cannot answer that from these headlines."), null);
});

test("an answer from Wikipedia names the article it quotes in sources", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    // News answers with nothing about the entity; Wikipedia answers with its article.
    if (url.includes("news.google.com")) return new Response("<rss><channel></channel></rss>", { status: 200 });
    return new Response(JSON.stringify({ title: "OpenAI", extract: "OpenAI is an American artificial intelligence organization. Its chief executive is Sam Altman." }), { status: 200 });
  }) as unknown as typeof globalThis.fetch;
  try {
    const r = await webSearch("Who is the CEO of OpenAI?");
    if (r.verdict === "answered" && r.background) assert.deepEqual(r.sources, ["https://en.wikipedia.org/wiki/OpenAI"]);
    else assert.fail(`expected a Wikipedia answer, got ${r.verdict}: ${r.reason}`);
  } finally {
    globalThis.fetch = original;
  }
});

test("a timeless answer's sources are the citations it marks, not every page read (Codex audit, 2026-11-22)", () => {
  const c = [
    { n: 1, url: "https://en.wikipedia.org/wiki/Pride_%26_Prejudice_(2005_film)" },
    { n: 2, url: "https://en.wikipedia.org/wiki/Pride_and_Prejudice" },
    { n: 3, url: "https://en.wikipedia.org/wiki/Pride_and_Prejudice_and_Zombies" },
    { n: 4, url: null },
  ];
  assert.deepEqual(citedUrls(`"Pride and Prejudice is a novel by English author Jane Austen." [2]`, c), ["https://en.wikipedia.org/wiki/Pride_and_Prejudice"]);
  assert.deepEqual(citedUrls("A [1] and B [2] [2] and C [4]", c), [c[0]!.url, c[1]!.url]);
  assert.deepEqual(citedUrls("No marker here.", c), []);
});

test("a timeless question served by web search names its cited source (live)", async () => {
  const r = await webSearch("Who wrote Pride and Prejudice?");
  assert.equal(r.verdict, "answered");
  assert.match(r.reason, /Jane Austen/);
  assert.ok(r.sources.includes("https://en.wikipedia.org/wiki/Pride_and_Prejudice"), JSON.stringify(r.sources));
  assert.ok(!r.sources.some((u) => /Zombies/.test(u)), JSON.stringify(r.sources));
});

test("a documentation passage is picked by the question's predicate, not by the page's subject (Codex review, 2026-11-22)", () => {
  const passages = [
    "Task groups combine a task creation API with a convenient and reliable way to wait for all tasks in the group to finish.",
    "If cancel() is called before entering the task group, the group will be cancelled upon entry, so an unused asyncio.TaskGroup can be passed on.",
    "Cancel the task group. This is a non-exceptional, early exit of the task group's lifetime.",
    "The first time any of the tasks belonging to the group fails with an exception other than asyncio.CancelledError, the remaining tasks in the group are cancelled.",
    "async def main(): try: async with asyncio.timeout(10): await long_running_task() except TimeoutError: print(x)",
  ];
  assert.equal(bestPassage(passages, ["handle", "exceptions"])?.index, 3, "not the non-exceptional one, not the code");
  assert.equal(bestPassage(passages, ["cancel"])?.index, 1);
  assert.equal(bestPassage(passages, ["taskgroup"], true)?.index, 1);
  assert.equal(bestPassage(passages, ["raises"])?.index, 3, "a task that raises is one that fails with an exception");
});

test("a price prediction is not evidence about an acquisition", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const title = "Anthropic Stock Price Prediction 2027: Can ANT Reach $200?";
  globalThis.fetch = async url => String(url).includes("news.google.com")
    ? new Response(`<rss><channel><item><title>${title} - Coinpaper</title><link>https://news.google.com/rss/articles/A</link><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`)
    : new Response("{}", { status: 404 });
  const result = await webSearch("Will Anthropic be acquired in 2027?");
  assert.equal(result.verdict, "no_results");
  assert.equal(result.articles.length, 0);
  assert.doesNotMatch(result.reason, /Stock Price Prediction/);
});

test("a missing live spot price never falls back to market headlines", async t => {
  const { clearTickerCache } = await import("../src/cryptoprice");
  clearTickerCache();
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; clearTickerCache(); });
  let requestedNews = false;
  globalThis.fetch = async url => {
    if (String(url).includes("news.google.com")) requestedNews = true;
    return new Response("{}", { status: 503 });
  };
  const r = await webSearch("What is the current spot price of Bitcoin in USD and its 24-hour market capitalization?");
  assert.equal(r.verdict, "unknown");
  assert.equal(r.error, "upstream_unavailable");
  assert.equal(requestedNews, false);
});

test("the merger and the target must appear in the same roundup item", async () => {
  const { acquisitionReport } = await import("../src/websearch");
  assert.equal(acquisitionReport("Potential Tesla-SpaceX Merger, Anthropic CEO’s Warning", "Anthropic"), false);
  assert.equal(acquisitionReport("Anthropic staff discussed world takeover", "Anthropic"), false);
  assert.equal(acquisitionReport("Anthropic CEO considers a merger", "Anthropic"), true);
});
