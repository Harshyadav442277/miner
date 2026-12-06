// Independent reader of the RAW list files (no miner code): node lookup.js <regex> [...]
const fs = require("fs");
function parseCsv(text) {
  const rows = []; let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') q = false; else field += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(field); field = ""; if (row.some((f) => f.trim())) rows.push(row); row = []; }
    else field += c;
  }
  row.push(field); if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}
const D = "C:/Users/hyada/tg-deploy/sanctions-w/data/";
const sdn = parseCsv(fs.readFileSync(D + "SDN.CSV", "latin1"));
const alt = parseCsv(fs.readFileSync(D + "ALT.CSV", "latin1"));
const cons = parseCsv(fs.readFileSync(D + "CONS_PRIM.CSV", "latin1"));
const consAlt = parseCsv(fs.readFileSync(D + "CONS_ALT.CSV", "latin1"));
const altBy = new Map();
for (const r of [...alt, ...consAlt]) altBy.set(r[0].trim(), [...(altBy.get(r[0].trim()) || []), r[3]]);
const un = fs.readFileSync(D + "un.xml", "utf8");
const uk = fs.readFileSync(D + "uk.xml", "utf8");
const eu = fs.readFileSync(D + "eu.xml", "utf8");
const get = (b, t) => [...b.matchAll(new RegExp(`<${t}>([^<]*)</${t}>`, "g"))].map((m) => m[1]);
for (const pat of process.argv.slice(2)) {
  const re = new RegExp(pat, "i");
  console.log(`=== ${pat}`);
  for (const [tag, rows] of [["SDN", sdn], ["CONS", cons]]) {
    for (const r of rows) {
      const id = r[0].trim();
      const names = [r[1], ...(altBy.get(id) || [])];
      if (names.some((n) => re.test(n))) {
        console.log(`${tag} ${id} | ${r[1]} | ${r[2]} | ${r[3]} | alts=${(altBy.get(id) || []).slice(0, 5).join(" / ")} | ${(r[11] || "").slice(0, 110)}`);
      }
    }
  }
  for (const [kind] of [["INDIVIDUAL"], ["ENTITY"]]) {
    for (const m of un.matchAll(new RegExp(`<${kind}>([\\s\\S]*?)</${kind}>`, "g"))) {
      const b = m[1];
      const name = ["FIRST_NAME", "SECOND_NAME", "THIRD_NAME", "FOURTH_NAME"].map((t) => get(b, t)[0]).filter(Boolean).join(" ");
      const names = [name, ...get(b, "ALIAS_NAME"), ...get(b, "NAME_ORIGINAL_SCRIPT")];
      if (names.some((n) => re.test(n))) console.log(`UN ${get(b, "REFERENCE_NUMBER")[0]} | ${name} | ${kind} | ${get(b, "UN_LIST_TYPE")[0]} | aliases=${get(b, "ALIAS_NAME").slice(0, 3).join(" / ")} | dob=${(b.match(/<YEAR>(\d+)/) || [])[1]}`);
    }
  }
  for (const m of uk.matchAll(/<Designation>([\s\S]*?)<\/Designation>/g)) {
    const b = m[1];
    const names = [...get(b, "Name6"), ...get(b, "Name1"), ...get(b, "NameNonLatinScript")];
    const whole = [...b.matchAll(/<Name>([\s\S]*?)<\/Name>/g)].map((n) => ["Name1", "Name2", "Name3", "Name4", "Name5", "Name6"].map((t) => get(n[1], t)[0]).filter(Boolean).join(" "));
    if ([...whole, ...names].some((n) => re.test(n))) console.log(`UK ${get(b, "UniqueID")[0]} | ${whole[0]} | ${get(b, "IndividualEntityShip")[0]} | ${get(b, "RegimeName")[0]} | n=${whole.length} | dob=${get(b, "DOB")[0]}`);
  }
  let n = 0;
  for (const m of eu.matchAll(/<sanctionEntity\b([^>]*)>([\s\S]*?)<\/sanctionEntity>/g)) {
    const b = m[2];
    const names = [...b.matchAll(/<nameAlias\b[^>]*wholeName="([^"]*)"/g)].map((x) => x[1]);
    if (names.some((x) => re.test(x))) { if (n++ < 6) console.log(`EU ${(m[1].match(/euReferenceNumber="([^"]*)"/) || [])[1]} | ${names[0]} | n=${names.length} | ${(b.match(/<subjectType[^>]*code="([^"]*)"/) || [])[1]} | ${(b.match(/programme="([^"]*)"/) || [])[1]}`); }
  }
}
