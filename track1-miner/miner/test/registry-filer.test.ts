import assert from "node:assert/strict";
import { test } from "node:test";
import { askedSentence, namesRecord } from "../src/registry";

const ask = (q: string) => askedSentence(q, "NVIDIA CORPORATION", null, null, "US-DE", "DE");

test("a yes or no leads a question about the state of registration", () => {
  assert.match(ask("Is Nvidia registered in Delaware?"), /^Yes: NVIDIA CORPORATION is incorporated in Delaware \(DE\)\. /);
  assert.match(ask("Is Nvidia incorporated in Nevada?"), /^No: NVIDIA CORPORATION is incorporated in Delaware/);
});

test("a listed parent's SEC record is not the subsidiary's", () => {
  const ab = { id: "x", attributes: { entity: { legalName: { name: "Spotify AB" } }, registration: { status: "ISSUED" } } } as Parameters<typeof namesRecord>[1];
  assert.equal(namesRecord("SPOTIFY TECHNOLOGY S.A.", ab), false);
});
