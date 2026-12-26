/** node compare-screening.cjs BASE_DIST NEW_DIST PATH_TO_INDEX_JSON */
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const [before, after, snapshot] = process.argv.slice(2);
const baseline = require(resolve(before, "sanctions.js"));
const candidate = require(resolve(after, "sanctions.js"));
const data = require(resolve(snapshot));
const lists = require(resolve(after, "sanctions-index.js")).decodeIndex(data, Date.parse(data.built_at));
assert.ok(lists);
let seed = 1;
const random = () => seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
function word() {
  return Array.from({ length: random() % 37 }, () => String.fromCharCode(97 + random() % 7)).join("");
}
for (let i = 0; i < 50000; i++) {
  const x = word(), y = word();
  assert.equal(baseline.jaroWinkler(x, y), candidate.jaroWinkler(x, y));
}
const cases = ["Superstate Inc.", "Ondo Finance Inc.", "Ondo USDY LLC", "Securitize, Inc.", "Vladimir Putin",
  "Kim Jong Un", "Viktor But", "Bank Melli Iran", "Johnson & Johnson", "Sergey Ivanov", "Sberbank", "Example Widgets Limited"];
const times = [[], []];
for (let pass = 0; pass < 2; pass++) {
  for (const [i, name] of cases.entries()) {
    const subject = baseline.screeningSubject("", name);
    const matches = [];
    for (const k of (pass + i) % 2 ? [1, 0] : [0, 1]) {
      const start = performance.now();
      matches[k] = [baseline, candidate][k].screenParties(subject, lists);
      const ms = performance.now() - start;
      if (i || pass) times[k].push(ms); // Exclude token index construction.
    }
    assert.deepEqual(matches[0], matches[1], name);
  }
}
console.log(data.built_at, lists.parties.length, "records. All comparisons passed.");
console.table(times.map(rows => ({
  n: rows.length, median_ms: rows.sort((a, b) => a - b)[Math.floor(rows.length / 2)],
  mean_ms: rows.reduce((a, b) => a + b) / rows.length
})));
