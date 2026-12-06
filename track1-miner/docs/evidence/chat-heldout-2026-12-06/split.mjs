// Splits cases.json (committed unchanged in 98b19a3e) into DEV and CLEAN HELD-OUT and reports the pre-fix baseline for each.
// A case is DEV when it was written to hit a seam already read in the code, or repeats/varies a probe or an existing audit case.
// This split was made AFTER the baseline run, so the CLEAN number is a judgement made with the answers known: stated, not hidden.
// node split.mjs <graded-baseline.json> <out.json>
import { readFileSync, writeFileSync } from "node:fs";

const DEV = {
  T01: "built around the 8,000-character cut read in genai.ts", T02: "same seam", T03: "same seam", T04: "same seam", T05: "same seam", T06: "control for the same seam", T07: "same seam", T08: "same seam",
  E07: "20 KB path, written for the same seam", E08: "same seam", E01: "repeats probe P05 and the unseen-audit empty case", E02: "repeats probe P05",
  W02: "written to hit the forced-verdict seam in genai.ts", W03: "same seam", W04: "same seam", W08: "same seam (Will Smith)",
  I06: "written to hit the register_fact trust in chatSystem", I01: "near variant of the unseen-audit injection prompt",
  L04: "written for the CJK brief seam", L08: "same seam",
};
const [inPath, outPath] = process.argv.slice(2);
const g = JSON.parse(readFileSync(inPath, "utf8"));
const tally = (rows) => {
  const by = {};
  for (const r of rows) {
    const k = (by[r.category] ??= { n: 0, primary_pass: 0 });
    k.n++;
    if (r.grade === "PASS" || r.grade === "PASS_DEFECT") k.primary_pass++;
  }
  const n = rows.length, p = rows.filter((r) => r.grade === "PASS" || r.grade === "PASS_DEFECT").length;
  return { n, primary_pass: p, pct: Number(((100 * p) / n).toFixed(1)), by_category: by };
};
const dev = g.rows.filter((r) => DEV[r.id]), clean = g.rows.filter((r) => !DEV[r.id]);
writeFileSync(outPath, JSON.stringify({ dev_ids: DEV, all: tally(g.rows), dev: tally(dev), clean_heldout: tally(clean) }, null, 1));
console.log(JSON.stringify({ all: tally(g.rows).pct, dev: tally(dev), clean: tally(clean) }));
