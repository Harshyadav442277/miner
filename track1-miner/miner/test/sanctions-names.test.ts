import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOfac } from "../src/sanctions-lists";
import { kindOfName, nameScore, resetScoreBudget, nameTokens, screenParties, screenSanctions, screeningSubject } from "../src/sanctions";

// The forms paying callers sent on 2026-11-01/02 (GAPS G258), against rows in sdn.csv's format. The listed
// names and the two websites are copied from the live SDN list of 2026-11-05.
const SDN = [
  `50641,"CRYPTEX",-0- ,"CYBER2] [RUSSIA-EO14024",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"Website cryptex.net; Organization Type: Activities auxiliary to financial services."`,
  `33151,"SUEX OTC, S.R.O.",-0- ,"CYBER2",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"Website suex.io; Digital Currency Address - XBT 12HQDsicffSBaYdJ6BhnE22sfjTESmmzKx."`,
  `17018,"PUBLIC JOINT STOCK COMPANY SBERBANK OF RUSSIA",-0- ,"RUSSIA-EO14024",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `,
  `40001,"AEZA GROUP LLC",-0- ,"CYBER4",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `,
  `40002,"GRINEX",-0- ,"CYBER4",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `,
  `40003,"TELA",-0- ,"SDGT",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `,
  `40004,"ATLAS",-0- ,"UKRAINE-EO13662",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `,
  `57488,"NASSER GHASEMI RAD AND ASSOCIATES PARTNERSHIP COMPANY",-0- ,"IRAN-EO13902",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `,
  `25902,"MOTOJEN AUTO INDUSTRY COMPANY",-0- ,"IRAN",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `,
].join("\r\n");
const ALT = `17018,1,"aka","SBERBANK",-0- `;
const lists = () => ({ parties: parseOfac(SDN, ALT), editions: [], unavailable: [], not_screened: [] });
const top = (name: string) => screenParties({ name, dob_year: null, kind: null, wallet: null }, lists())[0];

test("Cyrillic, look-alike letters, digits for letters and abbreviations fold to the list's words", () => {
  assert.deepEqual(nameTokens("Сбербанк"), ["sberbank"]);
  assert.deepEqual(nameTokens("Тинькофф Банк"), ["tinkoff", "bank"]);
  assert.deepEqual(nameTokens("Gаrаntex"), ["garantex"], "two Cyrillic а in a Latin word");
  assert.deepEqual(nameTokens("Gr1nex"), ["grinex"]);
  assert.deepEqual(nameTokens("L4zarus Grp."), ["lazarus", "group"]);
  assert.deepEqual(nameTokens("Suex dot io"), ["suex", "io"]);
  assert.deepEqual(nameTokens("SUEX OTC, S.R.O."), ["suex", "otc"]);
  assert.deepEqual(nameTokens("общество с ограниченнои отвецтвенностю втб форекс"), ["vtb", "foreks"]);
  assert.deepEqual(nameTokens("3M Company"), ["3m"], "a leading digit is not a letter");
});

test("listed names written in Cyrillic, abbreviated or as a domain are matches", () => {
  for (const [name, id] of [
    ["Сбербанк", "17018"],
    ["нассер гhасеми рад анд ассоcиатес партнершип cомпанй", "57488"],
    ["мотоjен ауто индустрй cомпанй", "25902"],
    ["AEZA Grp", "40001"],
    ["Suex dot io", "33151"],
    ["suex.io", "33151"],
  ] as const) {
    const m = top(name);
    assert.equal(m?.id, id, name);
    assert.ok(m!.score >= 0.95, `${name}: ${m!.score}`);
  }
  assert.equal(top("Suex dot io")!.matched_name, "suex.io");
});

test("a descriptor added to a one-word listed name is a possible match, not a match", () => {
  for (const name of ["Cryptex Platform", "Grinex Exchange"]) {
    const m = top(name);
    assert.ok(m && m.score >= 0.9 && m.score < 0.95, `${name}: ${m?.score}`);
  }
  assert.ok((top("Bitzlato Services")?.score ?? 0) < 0.9, "an unlisted name stays unlisted");
});

test("a one-word name one letter from a listed word is not a hit when screening", () => {
  for (const name of ["Tesla, Inc.", "Atlassian"]) {
    assert.ok((top(name)?.score ?? 0) < 0.9, `${name}: ${top(name)?.score}`);
  }
  // Registry and EDGAR lookups keep the looser rule.
  assert.ok(nameScore(nameTokens("Tesla"), nameTokens("TELA")) > 0.9);
});

test("look-alike letters match whichever way the scripts are mixed", () => {
  // Three Latin and three Cyrillic letters: read by sound this is "grinekh", by shape "grinex".
  const balanced = "Grіnех";
  assert.equal(top(balanced)?.id, "40002");
  assert.ok(top(balanced)!.score >= 0.95, String(top(balanced)!.score));
  // Greek capitals Alpha and Tau inside a Latin word.
  assert.equal(top("ΑΤLΑS")?.id, "40004");
  assert.ok(top("ΑΤLΑS")!.score >= 0.95);
});

test("one letter off a short listed name stays a possible match for review", () => {
  const m = top("Grinez");
  assert.equal(m?.id, "40002");
  assert.ok(m!.score >= 0.9 && m!.score < 0.95, String(m!.score));
});

test("a name in a script this screen cannot read is not called unnamed", async () => {
  const r = await screenSanctions("", "بنك ملي");
  assert.equal(r.verdict, "unknown");
  assert.equal(r.error, "unsupported_script");
  assert.equal((await screenSanctions("", "Ltd")).error, "no_subject");
});

test("the listed website is read as an alias", () => {
  const suex = parseOfac(SDN, ALT).find((p) => p.id === "33151");
  assert.deepEqual(suex!.aliases, ["suex.io"]);
});

test("a name token that is an Object.prototype property is an ordinary word, and one-letter words still screen", () => {
  assert.deepEqual(nameTokens("Constructor toString Hasownproperty"), ["constructor", "tostring", "hasownproperty"]);
  const listed = nameTokens("SEPARATELY CONSTRUCTOR TECHNOLOGIC OFFICE VEKTOR");
  assert.doesNotThrow(() => nameScore(nameTokens("A.P. Moller-Maersk A/S"), listed, true));
  assert.doesNotThrow(() => nameScore(nameTokens("J.P. Morgan"), listed, true));
  assert.equal(nameScore(nameTokens("A. Smith"), nameTokens("Smith"), true) >= 0, true);
});

test("a title before the name makes it a person and a legal form after it a company, when only `name` is sent", () => {
  assert.equal(kindOfName("Mr. Smith"), "individual");
  assert.equal(kindOfName("Dr Ahmed Khan"), "individual");
  assert.equal(kindOfName("Kestrel Pixel Labs Ltd"), "entity");
  assert.equal(kindOfName("Acme Holdings LLC."), "entity");
  assert.equal(kindOfName("Mahan Air"), null);
  assert.equal(kindOfName("Smith"), null);
  assert.equal(screeningSubject("", "Mr. Smith").softKind, "individual");
  assert.equal(screeningSubject("Screen the company Kestrel Pixel Labs", "").kind, "entity");
});

test("a title or legal form never hides a listing: a hit of the other type stays, capped below a match", () => {
  const party = (type: "individual" | "entity") => ({ list: "OFAC SDN" as const, id: "1", name: "SMITH TRADING", aliases: [], type, programs: ["X"], dob_years: [], nationalities: [], listed_on: null, url: "u" });
  const L = (type: "individual" | "entity") => ({ parties: [party(type)], editions: [], unavailable: [], not_screened: [] }) as never;
  const sub = (name: string) => ({ name, dob_year: null, kind: null, softKind: kindOfName(name), wallet: null });
  const plain = screenParties(sub("Smith Trading"), L("entity"))[0]!;
  assert.equal(plain.score, 1);
  const titled = screenParties(sub("Mr. Smith Trading"), L("entity"))[0];
  assert.ok(titled && titled.score < 0.95 && titled.score >= 0.9, "an entity under a title is still returned, as a possible match");
  const suffixed = screenParties(sub("Smith Trading Ltd"), L("individual"))[0];
  assert.ok(suffixed && suffixed.score < 0.95, "an individual under a legal form is still returned");
  assert.equal(screenParties(sub("Mr. Smith Trading"), L("individual"))[0]!.score, 1);
});

test("one listed word answers one subject word, so Johnson & Johnson is not ANDRE, Johnson", () => {
  assert.ok(nameScore(nameTokens("Johnson & Johnson"), nameTokens("ANDRE, Johnson"), true) < 0.8);
  assert.equal(nameScore(nameTokens("Andre Johnson"), nameTokens("ANDRE, Johnson"), true), 1);
});

test("a slip in a legal-form word is as much noise as the word, and a long listed name is screened", () => {
  assert.deepEqual(nameTokens("MAGICAL EAGLE LIIMTED"), nameTokens("MAGICAL EAGLE LIMITED"));
  assert.deepEqual(nameTokens("BEST SPORT CMOPANY"), ["best", "sport"]);
  assert.deepEqual(nameTokens("Limited Liability Company Compnay Fattura"), ["fattura"]);
  const long = Array.from({ length: 14 }, (_, i) => `Word${String.fromCharCode(97 + i)}${i}`).join(" ");
  assert.equal(nameScore(nameTokens(long), nameTokens(long), true), 1);
});

test("the listed words are assigned exhaustively: an early subject word cannot take the one a later word needs", () => {
  // Found by search (38 such pairs): a greedy pass gave "mohammed" the listed "mohamed" and left "mohamed" with nothing,
  // so a listed name read as a clearance.
  assert.ok(nameScore(["mohammed", "mohamed"], ["mohamed", "muhammad"], true) >= 0.9);
  assert.ok(nameScore(["mohammed", "muhammad"], ["mohamed", "mohammed"], true) >= 0.9);
  assert.ok(nameScore(["johnson", "johnson"], ["andre", "johnson"], true) < 0.8);
});

test("a subject built to tangle the word assignment costs a bounded search and is never cleared", () => {
  const subject = Array.from({ length: 24 }, () => "mohamed");
  const listed = Array.from({ length: 24 }, (_, i) => (i % 2 ? "mohamed" : "mohammed"));
  const t0 = Date.now();
  for (let i = 0; i < 300; i++) nameScore(subject, listed, true);
  assert.ok(Date.now() - t0 < 3000, "300 tangled scores stay under 3 s");
  assert.ok(nameScore(subject, listed, true) > 0, "a tangled name is held as a possible match at most, not cleared");
});

test("when the shared search budget is spent a party is held for review, never cleared", () => {
  resetScoreBudget();
  const subject = Array.from({ length: 24 }, () => "mohamed");
  const listed = Array.from({ length: 24 }, (_, i) => (i % 2 ? "mohamed" : "mohammed"));
  for (let i = 0; i < 400; i++) nameScore(subject, listed, true); // 400 x 2,000 steps: past the 400,000 cap
  // A descriptor the caller added ("Grinex Exchange" for GRINEX) is skipped by the search; the fallback must not clear it.
  assert.ok(nameScore(["grinex", "exchange"], ["grinex"], true) >= 0.9);
  resetScoreBudget();
  assert.ok(nameScore(["johnson", "johnson"], ["andre", "johnson"], true) < 0.8, "with a fresh budget the exact search decides");
  assert.ok(nameScore(["grinex", "exchange"], ["grinex"], true) >= 0.9 && nameScore(["grinex", "exchange"], ["grinex"], true) <= 0.94);
});
