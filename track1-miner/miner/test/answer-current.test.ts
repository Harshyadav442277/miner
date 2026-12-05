import { test } from "node:test";
import assert from "node:assert/strict";
import { citedAnswer } from "../src/qa";

// G423 audit, 2026-12-05: "Who is the current CEO of Apple?" was answered "Tim Cook" from Wikipedia's introduction; the
// office's own record (Wikidata) names its current holder.

test("a current-holder question is answered from the office's record, cited to Wikidata", async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const claim = (id: string, start: string, end?: string) => ({ mainsnak: { datavalue: { value: { id } } }, rank: "normal",
    qualifiers: { P580: [{ datavalue: { value: { time: `+${start}T00:00:00Z`, precision: 11 } } }], ...(end ? { P582: [{ datavalue: { value: { time: `+${end}T00:00:00Z`, precision: 11 } } }] } : {}) } });
  globalThis.fetch = (async (url: string) => {
    const p = new URL(String(url)).searchParams;
    switch (p.get("action")) {
      case "wbsearchentities": return Response.json({ search: [{ id: "Q312", label: "Apple Inc.", match: { text: "Apple Inc." } }] });
      case "wbgetclaims":
        if (p.get("entity") === "Q312") return Response.json({ claims: { P169: [claim("Q1", "2011-08-24", "2026-01-01"), claim("Q2", "2026-01-02")] } });
        return Response.json({ claims: { P570: [] } });
      case "wbgetentities": return Response.json({ entities: { [p.get("ids")!]: { labels: { en: { value: p.get("ids") === "Q2" ? "John Ternus" : "Tim Cook" } } } } });
      default: throw new Error(`unexpected ${url}`);
    }
  }) as typeof globalThis.fetch;
  const r = await citedAnswer("Who is the current CEO of Apple?");
  assert.equal(r.method, "structured_record");
  assert.match(r.reason, /John Ternus/);
  assert.doesNotMatch(r.reason, /Tim Cook/);
  assert.equal(r.citations?.[0]?.kind, "Wikidata");
});
