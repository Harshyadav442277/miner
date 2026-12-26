import { test } from "node:test";
import assert from "node:assert/strict";
import { ownerAsk, sponsorOnly } from "../src/research-sponsor";
import { answerResearch } from "../src/research";

test("a sponsor named with no drug is read", () => {
  assert.equal(sponsorOnly("Will Alligator Bioscience AB's trial show positive results?"), "Alligator Bioscience");
  assert.equal(sponsorOnly("What does research say about creatine?"), null);
});

test("a sponsor's trials are answered from the registry's sponsor field", async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (u: string) => {
    asked.push(String(u));
    if (!String(u).includes("clinicaltrials.gov")) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify({ totalCount: 7, studies: [{ protocolSection: {
      identificationModule: { nctId: "NCT00000001", briefTitle: "Mitazalimab study" }, statusModule: { overallStatus: "RECRUITING" } } }] }));
  }) as typeof fetch;
  try {
    const r = await answerResearch("Will Alligator Bioscience AB's trial show positive results?");
    assert.ok(asked.some((u) => u.includes("query.spons=Alligator%20Bioscience")));
    assert.match(r.reason, /^Not known yet: the study NCT00000001 .*lists 7 registered trials sponsored by or with Alligator Bioscience/);
    assert.equal(r.citations.length, 0);
  } finally {
    globalThis.fetch = real;
  }
});
