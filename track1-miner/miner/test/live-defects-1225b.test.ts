import { test } from "node:test";
import assert from "node:assert/strict";
import { hazardSentence, officialAlertAnswer } from "../src/alertcheck";
import { parseDate, parseQuery } from "../src/currency";
import { stageConflict } from "../src/eventoutcome";
import { asksFundamentals } from "../src/financial";
import { compareGas, comparedChains, resolveChain } from "../src/gas";
import { extractSubject } from "../src/newssearch";
import { findPapers, paperAuthor, wroteIt } from "../src/papers";
import { lookupRegistry } from "../src/registry";
import { lookupStockPrice, requestedDate } from "../src/stockprice";
import type { StormResult } from "../src/storm";
import { verifyTokenSupply } from "../src/token-supply";
import { namesCode, releasedProduct } from "../src/websearch";

/** Second pass over production, 2026-12-25 13:35 UTC. Each question here was answered wrongly (docs/evidence/release-2026-12-25/). */

async function withFetch(reply: (url: string, init?: { body?: string }) => Response, run: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string, init?: { body?: string }) => reply(String(u), init)) as unknown as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
}

test("the day of a date is not an amount of money", () => {
  assert.equal(parseQuery("EUR/USD rate on 15 November 2026").amount, null);
  assert.equal(parseQuery("What was the USD to INR rate on November 15, 2026?").amount, null);
  assert.equal(parseQuery("Convert 100 USD to EUR on 15 November 2026").amount, 100);
  assert.equal(parseQuery("Convert 15 EUR to USD").amount, 15);
  assert.equal(parseQuery("Convert 250 USD to MAD").amount, 250);
  assert.equal(parseDate("EUR/USD rate on 15 November 2026"), "2026-11-15");
});

test("a share price on a date written in words is that day's close", async () => {
  assert.equal(requestedDate("What did Apple close at on 1 December 2026?"), "2026-12-01");
  assert.equal(requestedDate("What is Apple trading at?"), null);
  const now = new Date("2026-12-25T13:00:00Z");
  const at = (d: string): number => Date.parse(`${d}T14:30:00Z`) / 1000;
  const chart = Response.json.bind(Response);
  await withFetch((u) => u.includes("/chart/")
    ? chart({ chart: { result: [{ meta: { currency: "USD", longName: "Apple Inc.", gmtoffset: -18_000 },
      timestamp: [at("2026-12-17"), at("2026-12-18")], indicators: { quote: [{ close: [100, 101.5] }] } }] } })
    : new Response("", { status: 503 }), async () => {
    const traded = await lookupStockPrice("What did AAPL close at on 18 December 2026?", "AAPL", now);
    assert.match(traded.reason, /closed at 101\.50 USD on 2026-12-18/);
    const sunday = await lookupStockPrice("What did AAPL close at on 20 December 2026?", "AAPL", now);
    assert.equal(sunday.date, "2026-12-18");
    assert.match(sunday.reason, /did not trade on 2026-12-20.*101\.50 USD on 2026-12-18/);
  });
});

test("winning a group is not winning the tournament", () => {
  assert.equal(stageConflict("Did Argentina win the 2026 World Cup?", "Will Argentina win Group J in the 2026 FIFA World Cup?"), true);
  assert.equal(stageConflict("Did Argentina win Group J at the 2026 World Cup?", "Will Argentina win Group J in the 2026 FIFA World Cup?"), false);
});

test("a comparison of chains reads every chain named", async () => {
  assert.deepEqual(comparedChains("Compare gas prices on Base and Arbitrum"), ["base", "arbitrum"]);
  assert.deepEqual(comparedChains("Is gas cheaper on Ethereum or Polygon?"), ["ethereum", "polygon"]);
  assert.deepEqual(comparedChains("What is the gas price on Base?"), []);
  assert.deepEqual(comparedChains("What are the base fee and priority fee on Arbitrum?"), []);
  assert.equal(resolveChain("", "What is the base fee on Arbitrum?").chain, "arbitrum");
  await withFetch((u, init) => {
    const m = (JSON.parse(init?.body ?? "{}") as { method?: string }).method;
    if (m === "eth_getBlockByNumber") return Response.json({ result: { number: "0x64" } });
    if (m === "eth_gasPrice") return Response.json({ result: /arb/i.test(u) ? "0x5f5e100" : "0x3b9aca00" });
    return Response.json({ error: { message: "unsupported" } });
  }, async () => {
    const r = await compareGas(["base", "arbitrum"]);
    assert.match(r.reason, /Gwei on Base .* and .*Gwei on Arbitrum .*Arbitrum is the lowest/);
    assert.equal(r.chains?.length, 2);
  });
});

test("papers by a person are that person's", async () => {
  assert.equal(paperAuthor("Papers by Geoffrey Hinton on capsule networks"), "Geoffrey Hinton");
  assert.equal(paperAuthor("Find research by Prof. Yoshua Bengio"), "Yoshua Bengio");
  assert.equal(paperAuthor("papers by citation count on CRISPR"), null);
  assert.equal(paperAuthor("Papers by Google DeepMind on protein folding"), null);
  const by = (n: string) => ({ authorships: [{ author: { display_name: n } }] });
  assert.equal(wroteIt(by("Geoffrey E. Hinton"), "Geoffrey Hinton"), true);
  assert.equal(wroteIt(by("G. Hinton"), "Geoffrey Hinton"), true);
  assert.equal(wroteIt(by("Sara Sabour"), "Geoffrey Hinton"), false);
  const urls: string[] = [];
  const work = (title: string, who: string, year: number) => ({ title, display_name: title, publication_year: year, publication_date: `${year}-01-01`,
    doi: `https://doi.org/10.1/${year}`, id: `https://openalex.org/W${year}`, relevance_score: 10, type: "article", ...by(who) });
  await withFetch((u) => { urls.push(decodeURIComponent(u)); return Response.json({ results: [
    work("Capsule networks for brains", "Someone Else", 2020), work("Matrix capsules with EM routing capsule networks", "Geoffrey E. Hinton", 2018)] }); }, async () => {
    const r = await findPapers("Papers by Geoffrey Hinton on capsule networks");
    assert.ok(urls[0]!.includes("raw_author_name.search:Geoffrey Hinton"), urls[0]);
    assert.match(r.reason, /by Geoffrey Hinton on capsule networks/i);
    assert.doesNotMatch(JSON.stringify(r), /Someone Else/);
    urls.length = 0;
    const all = await findPapers("Papers by Geoffrey Hinton");
    assert.ok(urls[0]!.includes("sort=cited_by_count:desc") && !/[?&]search=/.test(urls[0]!), urls[0]);
    assert.match(all.reason, /by Geoffrey Hinton: /);
  });
});

test("recent papers list recent ones first", async () => {
  const y = new Date().getUTCFullYear();
  const work = (title: string, year: number, score: number) => ({ title, display_name: title, publication_year: year, publication_date: `${year}-01-01`,
    doi: `https://doi.org/10.1/${year}`, id: `https://openalex.org/W${year}`, relevance_score: score, type: "article", authorships: [] });
  await withFetch(() => Response.json({ results: [work("Graph neural networks in drug discovery", y - 6, 90), work("Graph neural networks for drug discovery now", y - 1, 60)] }), async () => {
    const r = await findPapers("Recent papers on graph neural networks for drug discovery");
    assert.match(r.papers[0]!.title, /now$/);
  });
});

test("a numbered product is answered only from a source that names it", () => {
  assert.equal(releasedProduct("When does the iPhone 18 come out?"), "iPhone 18");
  assert.equal(releasedProduct("When was the PlayStation 5 released?"), "PlayStation 5");
  assert.equal(releasedProduct("When was Python 3 released?"), "Python 3");
  assert.equal(releasedProduct("Was it released in March 14?"), null);
  assert.equal(namesCode("iOS 18 was released on September 16, 2024.", ["iPhone 18"]), false);
  assert.equal(namesCode("Apple's iPhone 18 Pro went on sale.", ["iPhone 18"]), true);
});

test("what happened with a company is news about the company", () => {
  assert.equal(extractSubject("What happened with Boeing this week?"), "Boeing");
  assert.equal(extractSubject("What's going on with Intel?"), "Intel");
});

test("a dividend yield asked for is one of the figures reported missing", () => {
  assert.deepEqual(asksFundamentals("What is the dividend yield of Coca-Cola?"), ["dividend yield"]);
});

test("a named warning gets a yes or a no", async () => {
  const rip = { event: "Rip Current Statement", severity: "Moderate", headline: null, ends: null };
  const miami = "Miami, Florida, United States";
  assert.match(hazardSentence("Is there a hurricane warning for Miami?", miami, [rip])!, /^No: .*no active hurricane warning for Miami/);
  assert.match(hazardSentence("Is there a hurricane warning for Miami?", miami, [{ ...rip, event: "Hurricane Warning" }])!, /^Yes: a Hurricane Warning/);
  assert.equal(hazardSentence("Is there a hurricane warning for Miami?", miami, null), null, "an unread feed is not a no");
  assert.match(hazardSentence("Any tornado warnings in Texas?", "Texas, United States", [])!, /^No: .*anywhere in Texas\.$/, "read across the state");
  assert.equal(hazardSentence("Is there a flood warning for Chennai?", "Chennai, Tamil Nadu, India", []), null);
  await withFetch(() => Response.json({ features: [{ properties: rip }] }), async () => {
    const r = await officialAlertAnswer({ location: miami, latitude: 25.8, longitude: -80.2 } as StormResult, "Is there a hurricane warning for Miami?");
    assert.match(r!.reason, /^No: .*Active there now: Rip Current Statement/);
  });
});

test("the registry leads with what was asked and names the alias it matched", async () => {
  const rec = (name: string, other: string[]) => ({ id: "549300XXXXXXXXXXXX01", attributes: { lei: "549300XXXXXXXXXXXX01", entity: {
    legalName: { name }, otherNames: other.map((n) => ({ name: n })), legalAddress: { country: "US" }, headquartersAddress: { country: "US" },
    jurisdiction: "US-DE", status: "ACTIVE", registeredAs: "123", registeredAt: { id: "RA000602" }, category: "GENERAL" }, registration: { status: "ISSUED" } } });
  const serve = (r: unknown) => (u: string): Response => u.includes("lei-records") && !u.includes("parent") ? Response.json({ data: [r] }) : new Response("", { status: 404 });
  await withFetch(serve(rec("OAI INTERNATIONAL, INC.", ["OPENAI, L.L.C."])), async () => {
    assert.match((await lookupRegistry("Is OpenAI registered in Delaware?")).reason, /OAI INTERNATIONAL, INC\. \(also filed as OPENAI, L\.L\.C\.\)/);
  });
  await withFetch(serve(rec("Siemens Aktiengesellschaft", ["Siemens AG"])), async () => {
    assert.match((await lookupRegistry("What is the LEI of Siemens AG?")).reason, /^For Siemens Aktiengesellschaft, its LEI is 549300XXXXXXXXXXXX01\./);
  });
});

test("a chain written by its id is that chain (release preview, 2026-12-25)", async () => {
  await withFetch(() => Response.json({ error: { message: "down" } }), async () => {
    for (const [q, chain] of [["What is the total supply of USDC on chain 8453", "Base"], ["USDC total supply, chain id 42161", "Arbitrum"], ["total supply of USDC", "Ethereum"]]) {
      assert.match((await verifyTokenSupply(q!)).reason, new RegExp(`the ${chain}[^,]* RPCs`), q);
    }
  });
});
