import { test } from "node:test";
import assert from "node:assert/strict";
import { noticeSentence, notices, retractionAsk } from "../src/retraction";
import { findPapers } from "../src/papers";

const Q = "Has the 2020 Lancet paper by Mehra et al. (doi:10.1016/S0140-6736(20)31180-6) been retracted or corrected?";

test("reads the DOI of a retraction question whole", () => {
  assert.equal(retractionAsk(Q), "10.1016/S0140-6736(20)31180-6");
  assert.equal(retractionAsk("papers about retraction of the retina"), null);
});

test("says retracted only when a notice says so", () => {
  const found = notices([{ type: "retraction", updated: { "date-parts": [[2020, 6, 4]] } }]);
  assert.match(noticeSentence("d", "T", found), /^Yes, it has been retracted.*retraction dated 2020-06-04/);
  assert.match(noticeSentence("d", "T", []), /records no retraction/);
});

test("answers from Crossref's update notices", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ message: { title: ["T"], "updated-by": [{ type: "retraction" }] } }))) as typeof fetch;
  try {
    assert.match((await findPapers(Q)).reason, /has been retracted/);
  } finally {
    globalThis.fetch = real;
  }
});

test("Retraction Watch's date is used where the publisher's notice carries the article's own", () => {
  const at = (...d: number[]) => ({ "date-parts": [d] });
  assert.deepEqual(notices([{ type: "retraction", source: "retraction-watch", updated: at(2020, 6, 5) }, { type: "retraction", source: "publisher", updated: at(2020, 5, 22) },
    { type: "erratum", source: "publisher", updated: at(2020, 6, 13) }]).map((n) => `${n.type} ${n.date}`), ["retraction 2020-06-05", "erratum 2020-06-13"]);
});
