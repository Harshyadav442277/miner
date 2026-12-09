// usage: node split-diff.cjs <base-miner> <new-miner> <json files...> — every text field run through both builds' splitters
const fs = require("fs");
const path = require("path");
const load = (root) => ({
  opening: require(path.join(root, "dist-test/src/genai")).opening,
  chatOpening: require(path.join(root, "dist-test/src/chat-guard")).chatOpening,
  sentenceBrief: require(path.join(root, "dist-test/src/intent-fields")).sentenceBrief,
});
const [, , baseRoot, newRoot, ...files] = process.argv;
const a = load(baseRoot), b = load(newRoot);
const texts = new Set();
const walk = (v) => {
  if (typeof v === "string") { if (v.length > 20 && /\s/.test(v)) texts.add(v); }
  else if (Array.isArray(v)) v.forEach(walk);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!["params", "url", "sources"].includes(k)) walk(x);
};
for (const f of files) { try { walk(JSON.parse(fs.readFileSync(f, "utf8"))); } catch (e) { console.error("skip", f, e.message); } }
let moved = 0;
for (const t of texts) for (const fn of ["opening", "chatOpening", "sentenceBrief"]) {
  const x = a[fn](t), y = b[fn](t);
  if (x !== y) { moved++; console.log(`${fn}\n  base: ${x.slice(0, 200)}\n  new:  ${y.slice(0, 200)}`); }
}
console.log(`${texts.size} texts, ${moved} outputs moved`);
