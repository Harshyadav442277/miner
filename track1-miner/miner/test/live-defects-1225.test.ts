import { test } from "node:test";
import assert from "node:assert/strict";
import { filingAsk } from "../src/filings";
import { getHeadlines } from "../src/news";
import { envelope } from "../src/envelope";
import { kindsSentence } from "../src/weather-kinds";
import { verifyTokenSupply } from "../src/token-supply";

/** Each of these was answered wrongly on production on 2026-12-25 (docs/evidence/release-2026-12-25/). */

const word = (n: bigint): string => `0x${n.toString(16).padStart(64, "0")}`;
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

/** RPCs whose head is block 30,000,000. `old` answers an eth_call below the head: a value, or null for a pruned node. */
async function withSupply(old: bigint | null, run: (blocks: string[]) => Promise<void>): Promise<void> {
  const real = globalThis.fetch;
  const blocks: string[] = [];
  globalThis.fetch = (async (_u: string, init?: { body?: string }) => {
    const b = JSON.parse(String(init?.body ?? "{}")) as { method: string; params: [{ data: string }, string] };
    if (b.method === "eth_blockNumber") return Response.json({ result: "0x1c9c380" });
    blocks.push(b.params[1]);
    const past = Number(b.params[1]) < 29_999_000;
    if (past && old === null) return Response.json({ error: { code: -32000, message: "missing trie node" } });
    const v = b.params[0].data === "0x18160ddd" ? (past ? old! : 46_000_000n * 10n ** 6n) : b.params[0].data === "0x313ce567" ? 6n : 0n;
    return Response.json({ result: word(v) });
  }) as unknown as typeof fetch;
  try { await run(blocks); } finally { globalThis.fetch = real; }
}

test("supply at a named block is read at that block, never answered with today's", async () => {
  await withSupply(30_000_000n * 10n ** 6n, async (blocks) => {
    const r = await verifyTokenSupply(`What was the total supply of ${USDC} on Ethereum at block 24,807,458?`);
    assert.equal(r.verdict, "verified");
    assert.equal(r.block_number, 24_807_458);
    assert.equal(r.total_supply_raw, "30000000000000");
    assert.ok(blocks.every((b) => Number(b) === 24_807_458));
  });
  await withSupply(null, async () => {
    const r = await verifyTokenSupply("What was the total supply of USDC on Ethereum at block 24807458?");
    assert.equal(r.verdict, "unknown");
    assert.equal(r.error, "history_unavailable");
    assert.equal(r.total_supply, null);
    const f = await verifyTokenSupply("USDC supply on Ethereum at block 99000000");
    assert.equal(f.error, "future_block");
  });
});

test("supply on a past date is not answered with today's, and this year is not a past date", async () => {
  await withSupply(null, async () => {
    assert.equal((await verifyTokenSupply("What was the total supply of USDC on Ethereum in March 2023?")).error, "date_without_block");
    assert.equal((await verifyTokenSupply(`What is the total supply of USDC on Ethereum in ${new Date().getUTCFullYear()}?`)).verdict, "verified");
    assert.equal((await verifyTokenSupply("What is the total supply of USDC on Ethereum?")).verdict, "verified");
  });
});

test("supply: a chain id names its chain", async () => {
  await withSupply(null, async () => {
    for (const id of ["8453", "0x2105", "eip155:8453"]) assert.equal((await verifyTokenSupply("", "USDC", id)).chain, "base", id);
    assert.equal((await verifyTokenSupply("", "USDC", "1")).chain, "ethereum");
    assert.equal((await verifyTokenSupply("", "USDC", "99999")).error, "unsupported_chain");
  });
});

test("filings: the issuer of an ordinary question is found", () => {
  const now = new Date("2026-12-25T00:00:00Z");
  for (const [q, company, form] of [
    ["What did Tesla report in its latest 10-Q?", "Tesla", "10-Q"],
    ["What revenue did Nvidia report in its latest 10-Q?", "Nvidia", "10-Q"],
    ["Summarize Apple's most recent annual report", "Apple", "10-K"],
    ["When did Meta last file a 10-Q?", "Meta", "10-Q"],
    ["Has Tesla filed its latest 10-Q on SEC EDGAR?", "Tesla", "10-Q"],
    ["Latest 10-K filed by Amazon", "Amazon", "10-K"],
  ] as const) {
    const a = filingAsk(q, "", "", now);
    assert.equal(a.company, company, q);
    assert.equal(a.form, form, q);
  }
  assert.equal(filingAsk("", "Best Buy", "10-K", now).company, "Best Buy");
});

test("filings: a brand resolves to the one listed company whose title extends it", async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const rows = Object.fromEntries([...Array(1_000)].map((_, i) => [i, { cik_str: 5_000 + i, ticker: `Z${i}`, title: `FILLER ${i} CORP` }]));
  Object.assign(rows, { a: { cik_str: 1679788, ticker: "COIN", title: "Coinbase Global, Inc." }, b: { cik_str: 1, ticker: "AAA", title: "Orbit Systems Inc." }, c: { cik_str: 2, ticker: "BBB", title: "Orbit Global Inc." } });
  globalThis.fetch = (async (u: string) => (String(u).includes("company_tickers") ? Response.json(rows)
    : new Response('<span class="companyName">COINBASE INC. <acronym title="Central Index Key">CIK</acronym>#: <a href="/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0001577552">x</a>'))) as unknown as typeof fetch;
  const { resolveCiks } = await import("../src/edgar");
  assert.deepEqual((await resolveCiks("Coinbase", true))?.map((c) => c.cik), [1679788]);
  assert.equal(await resolveCiks("Orbit"), null, "two listed companies extend the name, so neither is assumed");
});

test("headlines: a title with a full stop does not end the answer, and only a request for the newest is sorted by time", async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const at = (h: number): string => new Date(Date.now() - h * 3_600_000).toUTCString();
  const item = (title: string, h: number): string => `<item><title>${title} - Paper</title><pubDate>${at(h)}</pubDate></item>`;
  globalThis.fetch = (async () => new Response(`<rss>${item("Chip maker opens its largest plant yet", 5)}${item("Small chips. Big possibilities for you.", 1)}</rss>`)) as unknown as typeof fetch;
  const top = await getHeadlines("Top technology headlines");
  assert.equal(top.headlines[0]!.title, "Chip maker opens its largest plant yet");
  assert.match(String((envelope(top) as { answer: string }).answer), /1\. Chip maker opens.* 2\. Small chips\. Big possibilities for you\./);
  assert.equal((await getHeadlines("Latest technology headlines")).headlines[0]!.title, "Small chips. Big possibilities for you.");
});

test("weather: a yes or no question about rain or snow is answered yes or no first", () => {
  const say = (q: string, place: string, span: string, condition: string, mm: number, snow = 0) =>
    kindsSentence(q, place, span, condition, mm, { rain_mm: mm - snow, snow_mm: snow, sleet_mm: 0, thunder: false, fog: false, max_wind_kmh: 10, clear_share: null });
  assert.equal(say("Will it rain in London tomorrow?", "London", "2026-12-26 (UTC)", "heavy rain", 5.3), "Yes: heavy rain is forecast for London over 2026-12-26 (UTC), with 5.3 mm of precipitation.");
  assert.match(String(say("Do I need an umbrella in Mumbai tomorrow?", "Mumbai", "x", "cloudy", 0)), /^No: no significant precipitation/);
  assert.match(String(say("Will it snow in Oslo this weekend?", "Oslo", "x", "heavy rain", 10.7)), /^No: no snow .* heavy rain is, with 10\.7 mm/);
  assert.match(String(say("Will it snow in Oslo?", "Oslo", "x", "snow", 4, 4)), /^Yes: snow is forecast/);
  assert.equal(say("What is the weather forecast for London?", "London", "x", "heavy rain", 5), null);
  assert.equal(say("How much rain will London get?", "London", "x", "heavy rain", 5), null);
});
