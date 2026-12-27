/** "Who wrote the paper X?" listed five other papers (production, 2026-12-25). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { findPapers, paperTitle } from "../src/papers";

test("an unquoted title is read from an authorship or date question", () => {
  assert.equal(paperTitle("Who wrote the paper Attention Is All You Need and when was it published?"), "Attention Is All You Need");
  assert.equal(paperTitle("When was Attention Is All You Need published?"), "Attention Is All You Need");
  assert.equal(paperTitle("Who are the authors of the paper titled Deep Residual Learning for Image Recognition?"), "Deep Residual Learning for Image Recognition");
  assert.equal(paperTitle("Who wrote about graph neural networks?"), null);
  assert.equal(paperTitle("Find papers on attention in vision"), null);
});

test("the authors and year lead", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => Response.json({ results: [{ title: "Attention Is All You Need", publication_year: 2017, cited_by_count: 137525,
    authorships: [{ author: { display_name: "Ashish Vaswani" } }, { author: { display_name: "Noam Shazeer" } }] }] })) as typeof globalThis.fetch;
  try {
    const r = await findPapers("Who wrote the paper Attention Is All You Need and when was it published?");
    assert.equal(r.reason, '"Attention Is All You Need" was written by Ashish Vaswani, Noam Shazeer and published in 2017, according to OpenAlex.');
  } finally { globalThis.fetch = original; }
});

test("a DOI question searches the title and leads with the DOI", async () => {
  assert.equal(paperTitle('What is the DOI of "Array programming with NumPy"?'), "Array programming with NumPy");
  const original = globalThis.fetch;
  globalThis.fetch = (async () => Response.json({ results: [{ title: "Array programming with NumPy", publication_year: 2020, doi: "https://doi.org/10.1038/s41586-020-2649-2" }] })) as typeof globalThis.fetch;
  try {
    const r = await findPapers('What is the DOI of "Array programming with NumPy"?');
    assert.equal(r.reason, 'The DOI of "Array programming with NumPy" (2020) is 10.1038/s41586-020-2649-2, according to OpenAlex.');
  } finally { globalThis.fetch = original; }
});
