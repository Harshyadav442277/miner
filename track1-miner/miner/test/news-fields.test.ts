import assert from "node:assert/strict";
import { test } from "node:test";
import { getHeadlines } from "../src/news";
import { openGate } from "./licence-fixtures";

test("headlines carry their links in order and the period they cover", async (t) => {
  openGate("google-news");
  const real = globalThis.fetch;
  const item = (title: string, day: string, n: number) =>
    `<item><title>${title} - Wire</title><link>https://news.google.com/rss/articles/${n}</link><pubDate>${day} Dec 2026 08:00:00 GMT</pubDate></item>`;
  globalThis.fetch = (async () => new Response(`<rss>${item("Chip makers report record orders", "24", 1)}${item("A new lab opens in Osaka", "22", 2)}</rss>`)) as typeof fetch;
  t.after(() => { globalThis.fetch = real; });
  const r = await getHeadlines("top technology headlines");
  assert.deepEqual(r.urls, ["https://news.google.com/rss/articles/1", "https://news.google.com/rss/articles/2"]);
  assert.equal(r.window, "published 2026-12-22 to 2026-12-24");
});
