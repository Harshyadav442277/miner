import { test } from "node:test";
import assert from "node:assert/strict";
import type { ListedParty } from "../src/sanctions-lists";
import { screenSanctions } from "../src/sanctions";
import { encodeIndex } from "../src/sanctions-index";
import { nameParts } from "../src/sanctions-prose";
import { fiveReads } from "./sanctions-fixtures";

// Production 2026-12-09 (build 68a1f8ee): a listed party with any word in front of its name was cleared at 0.85, through `name`
// (the engine's field) and through `query`: "Russian oligarch Roman Abramovich", "businessman Oleg Deripaska", "President
// Lukashenko", "Iranian airline Mahan Air", "KYC check: Viktor Vekselberg", "Igor Sechin, CEO of Rosneft", "North Korea's Kim
// Jong Un". The matcher needs every word of a subject to match a listed word, so one extra word turned a listing into a clearance.

const party = (id: string, name: string, o: Partial<ListedParty> = {}): ListedParty => ({
  list: "OFAC SDN", id, name, aliases: [], type: "individual", programs: ["X"], dob_years: [], nationalities: [], listed_on: null, wallets: [], url: null, ...o,
});
const entity = (id: string, name: string): ListedParty => party(id, name, { type: "entity" });

const reads = fiveReads();
reads[0]!.parties.push(
  party("a1", "ABRAMOVICH, Roman Arkadyevich"), party("d1", "DERIPASKA, Oleg Vladimirovich"), party("l1", "LUKASHENKO, Alexander Grigoryevich"),
  entity("ma1", "MAHAN AIR"), party("v1", "VEKSELBERG, Viktor Feliksovich"), party("s1", "SECHIN, Igor Ivanovich"), entity("r1", "ROSNEFT"),
  party("k1", "KIM, Jong Un"), party("t1", "TIMCHENKO, Gennady Nikolayevich"), party("b1", "BOUT, Viktor Anatolijevitch"),
  party("m1", "MADURO MOROS, Nicolas"), party("u1", "USMANOV, Alisher Burhanovich"), party("p1", "PUTIN, Vladimir Vladimirovich"),
  entity("sm1", "LLC SMITH"), entity("sb1", "PJSC SBERBANK"), entity("oc1", "OCEAN CARRIER LINES"), entity("qa1", "AL QAIDA"),
  // Listings a part of an innocent name came close to on the real lists (2026-12-09).
  party("kh1", "KHAN, Mali"), entity("bn1", "BANCO NACIONAL DE CUBA"), party("aq1", "AL-QAHTANI, Saud"),
  party("pv1", "PETROV, Vladimir Sergeevich"), party("sa1", "SAID ARIF", { aliases: ["Abdullah"] }),
);
const body = JSON.stringify(encodeIndex(reads, [], new Date().toISOString()));
globalThis.fetch = (async (url: string) =>
  String(url).endsWith("sanctions-index.json") ? new Response(body, { status: 200 }) : new Response("", { status: 503 })) as typeof globalThis.fetch;

const described: Array<[string, RegExp]> = [
  ["Russian oligarch Roman Abramovich", /ABRAMOVICH/],
  ["businessman Oleg Deripaska", /DERIPASKA/],
  ["tycoon Gennady Timchenko", /TIMCHENKO/],
  ["financier Viktor Vekselberg", /VEKSELBERG/],
  ["Venezuelan leader Nicolas Maduro", /MADURO/],
  ["Iranian airline Mahan Air", /MAHAN/],
  ["President Lukashenko", /LUKASHENKO/],
  ["Is Belarusian president Lukashenko sanctioned?", /LUKASHENKO/],
  ["Is Russian president Putin sanctioned?", /PUTIN/],
  ["KYC check: Viktor Vekselberg", /VEKSELBERG/],
  ["Due diligence on Alisher Usmanov", /USMANOV/],
  ["Can we hire Viktor Bout as a consultant?", /BOUT/],
  ["Igor Sechin, CEO of Rosneft", /SECHIN|ROSNEFT/],
  ["Roman Abramovich (Chelsea FC former owner)", /ABRAMOVICH/],
  ["North Korea's Kim Jong Un", /KIM/],
  ["the Russian state bank Sberbank", /SBERBANK/],
];

// Compliance systems send names in capitals. Without case, a role word or a word of the question is what ends a name.
described.push(["RUSSIAN OLIGARCH ROMAN ABRAMOVICH", /ABRAMOVICH/], ["PRESIDENT LUKASHENKO", /LUKASHENKO/],
  ["businessman oleg deripaska", /DERIPASKA/], ["KYC CHECK: VIKTOR VEKSELBERG", /VEKSELBERG/], ["IRANIAN AIRLINE MAHAN AIR", /MAHAN/]);

for (const [text, listed] of described) {
  test(`a listed party with words around its name is not cleared: ${text}`, async () => {
    for (const r of [await screenSanctions("", text), await screenSanctions(text)]) {
      assert.ok(r.verdict === "match" || r.verdict === "possible_match", `${r.verdict} for "${r.subject}": ${r.reason}`);
      assert.match(r.matches.map((m) => m.name).join(" "), listed);
    }
  });
}

// Security review, 2026-12-09: in one-case text, words before a listed name that no rule recognises, or a role word inside a
// listed name, must not turn the request into a clearance.
const oneCase: Array<[string, RegExp]> = [
  ["PAYMENT TO ACME TRADING DERIPASKA OLEG", /DERIPASKA/], ["payment to acme trading deripaska oleg", /DERIPASKA/],
  ["WIRE FUNDS ACME TRADING MAHAN AIR", /MAHAN/], ["invoice settlement acme mahan air", /MAHAN/],
  ["PAYMENT TO OCEAN CARRIER LINES", /OCEAN CARRIER/], ["payment to ocean carrier lines", /OCEAN CARRIER/],
  ["PLEASE PAY BILLIONAIRE ROMAN ABRAMOVICH", /ABRAMOVICH/], ["please pay billionaire roman abramovich", /ABRAMOVICH/],
];
for (const [text, listed] of oneCase) {
  test(`a listed party in one-case text is flagged or held for review, not cleared: ${text}`, async () => {
    for (const r of [await screenSanctions("", text), await screenSanctions(text)]) {
      assert.notEqual(r.verdict, "no_match", `${r.verdict} for "${r.subject}": ${r.reason}`);
      assert.match(r.matches.map((m) => m.name).join(" "), listed, `${r.verdict} "${r.subject}"`);
    }
  });
}

// Security review, 2026-12-09 (second pass): case is read per run, and a cap never drops the short tails or clears a request.
const perRun: Array<[string, RegExp]> = [
  ["Please check PAYMENT TO OLEG DERIPASKA before we wire it", /DERIPASKA/],
  ["Payment To Acme Trading Oleg Deripaska", /DERIPASKA/],
  ["ALPHA BRAVO CHARLIE DELTA, ECHO FOXTROT GOLF HOTEL, INDIA JULIET KILO LIMA, MIKE NOVEMBER OSCAR PAPA, QUEBEC ROMEO SIERRA MAHAN AIR", /MAHAN/],
];
for (const [text, listed] of perRun) {
  test(`a listed name is flagged or held for review wherever its run sits: ${text.slice(0, 60)}`, async () => {
    for (const r of [await screenSanctions("", text), await screenSanctions(text)]) {
      assert.notEqual(r.verdict, "no_match", `${r.verdict} for "${r.subject}": ${r.reason}`);
      assert.match(r.matches.map((m) => m.name).join(" "), listed, `${r.verdict} "${r.subject}"`);
    }
  });
}

test("a listed name that starts with a short word, after filler in one case, is not cleared", async () => {
  // Advisor review 2026-12-09: "PAYMENT ACME WIDGETS AL QAIDA" was cleared on the real lists; loose tails skipped every word of
  // three letters or fewer, so "AL QAIDA" was never read.
  for (const text of ["PAYMENT ACME WIDGETS AL QAIDA", "payment acme widgets al qaida"]) {
    const r = await screenSanctions("", text);
    assert.notEqual(r.verdict, "no_match", `${r.verdict} "${r.subject}"`);
    assert.match(r.matches.map((m) => m.name).join(" "), /QAIDA/);
  }
  assert.ok(nameParts("PAYMENT ACME WIDGETS AL QAIDA").parts.some((p) => p.name === "AL QAIDA" && p.loose));
  assert.ok(!nameParts("BANK OF AMERICA CORP").parts.some((p) => /^OF\b/.test(p.name)), "a joining word never starts a reading");
});

test("text past what is read is not cleared", async () => {
  const filler = "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor. ".repeat(6);
  assert.equal(nameParts(`${filler} Mahan Air`).dropped, true);
  const r = await screenSanctions("", `${filler} Payment to Acme`);
  assert.notEqual(r.verdict, "no_match", r.reason);
});

test("a listed name after 500 characters of filler is not cleared", async () => {
  // Security review, 2026-12-09: screenSanctions cut the request to 500 characters before nameParts saw it, so the length check
  // never fired and a name past it was never read.
  // One pasted token, so neither the 24-word limit nor the reading cap catches it.
  const filler = `ref:${"x".repeat(520)}`;
  for (const r of [await screenSanctions("", `${filler} Mahan Air`), await screenSanctions(`${filler} Mahan Air`)]) {
    assert.notEqual(r.verdict, "no_match", r.reason);
  }
});

test("a request with more readings than are screened is not cleared", async () => {
  const text = "ALPHA BRAVO CHARLIE DELTA ECHO, FOXTROT GOLF HOTEL INDIA JULIET, KILO LIMA MIKE NOVEMBER OSCAR, PAPA QUEBEC ROMEO SIERRA TANGO";
  assert.equal(nameParts(text).dropped, true);
  const r = await screenSanctions("", text);
  assert.equal(r.verdict, "unknown", r.reason);
  assert.equal(r.error, "needs_review");
});

test("a role word inside a run keeps the whole run, and adds the words after it", () => {
  assert.deepEqual(nameParts("PAYMENT TO OCEAN CARRIER LINES").parts.filter((p) => !p.loose).map((p) => p.name), ["OCEAN CARRIER LINES", "LINES"]);
  assert.deepEqual(nameParts("russian oligarch roman abramovich").parts.filter((p) => !p.loose).map((p) => p.name), ["oligarch roman abramovich", "roman abramovich"]);
});

test("a hit on part of the request is a possible match, never a match", async () => {
  const r = await screenSanctions("", "Russian oligarch Roman Abramovich");
  assert.equal(r.verdict, "possible_match");
  assert.ok(r.confidence <= 0.6, String(r.confidence));
  assert.equal(r.subject, "Roman Abramovich");
  assert.match(r.reason, /Russian oligarch Roman Abramovich/);
});

test("an unlisted party with words around its name is still cleared, or left unknown, never matched", async () => {
  for (const text of ["American CEO Tim Cook", "businessman John Doe", "Is Belarusian businessman John Doe sanctioned?", "Will Smith",
    "Do Kwon", "Tim Cook, CEO of Apple", "Satya Nadella (Microsoft chief executive)", "Bank of New York Mellon"]) {
    const r = await screenSanctions("", text);
    assert.ok(r.verdict === "no_match" || r.verdict === "unknown", `${text} -> ${r.verdict} "${r.subject}" ${r.matches[0]?.name ?? ""}`);
  }
});

test("a part of an innocent name is not screened as if it were the name", async () => {
  for (const text of ["National Bank of Canada", "Qatar National Bank", "Ivan Sergeyevich Petrov", "Mohammed bin Salman Al Saud",
    "Abdullah bin Zayed Al Nahyan", "Hassan Ali Khan", "Is Saudi crown prince Mohammed bin Salman sanctioned?"]) {
    // Reading a name without its first words made "AL SAUD", "ALI KHAN" and "NATIONAL BANK" possible matches (real lists, 2026-12-09).
    for (const r of [await screenSanctions("", text), await screenSanctions(text), await screenSanctions("", text.toUpperCase()),
      await screenSanctions("", text.toLowerCase())]) {
      assert.doesNotMatch(r.reason, /^Possible match, not a clearance/, `${text} -> ${r.verdict} "${r.subject}" ${r.matches[0]?.name ?? ""}`);
    }
  }
});

test("the parts of a request: names apart from the words around them, at most six", () => {
  assert.deepEqual(nameParts("Russian oligarch Roman Abramovich").parts.map((p) => p.name), ["Russian", "Roman Abramovich"]);
  assert.deepEqual(nameParts("President Lukashenko").parts, [{ name: "Lukashenko", titled: true, loose: false }]);
  assert.deepEqual(nameParts("North Korea's Kim Jong Un").parts.map((p) => p.name), ["Kim Jong Un"]);
  // Short lowercase words are part of a name; only one-case text is also read without its first words, as loose parts.
  assert.deepEqual(nameParts("Mohammed bin Salman Al Saud").parts.map((p) => p.name), ["Mohammed bin Salman Al Saud"]);
  assert.deepEqual(nameParts("Ivan Sergeyevich Petrov").parts.map((p) => p.name), ["Ivan Sergeyevich Petrov"]);
  assert.deepEqual(nameParts("IVAN SERGEYEVICH PETROV").parts.map((p) => [p.name, p.loose]), [["IVAN SERGEYEVICH PETROV", false], ["SERGEYEVICH PETROV", true]]);
  assert.deepEqual(nameParts("Igor Sechin, CEO of Rosneft").parts.map((p) => p.name), ["Igor Sechin", "CEO of Rosneft", "Rosneft"]);
  assert.deepEqual(nameParts("Is Belarusian president Lukashenko sanctioned?").parts.map((p) => p.name), ["Belarusian", "Lukashenko"]);
  // A loose part never starts at a joining word ("OF AMERICA"); a weak hit on one is held for review, never a flag.
  assert.deepEqual(nameParts("MOHAMMED BIN SALMAN AL SAUD").parts.filter((p) => p.loose).map((p) => p.name), ["AL SAUD", "SALMAN AL SAUD", "BIN SALMAN AL SAUD"]);
  assert.deepEqual(nameParts("QATAR NATIONAL BANK").parts.map((p) => [p.name, p.loose]), [["QATAR NATIONAL BANK", false], ["NATIONAL BANK", true]]);
  assert.ok(nameParts("Alpha Bravo Charlie Delta Echo Foxtrot ".repeat(10)).parts.length <= 14);
  assert.equal(nameParts("Alpha Bravo Charlie Delta Echo Foxtrot ".repeat(10)).dropped, true);
  assert.equal(nameParts("Russian oligarch Roman Abramovich").dropped, false);
});

test("an organisation name before a listed person does not clear the person (CEO of Rosneft Igor Sechin)", async () => {
  // Production and the four-route branch both cleared this (2026-12-10): the run ends "Rosneft Igor Sechin", and no part of
  // it was read without its first word.
  assert.ok(nameParts("Is the CEO of Rosneft Igor Sechin sanctioned?").parts.some((p) => p.name === "Igor Sechin" && p.loose));
  for (const r of [await screenSanctions("Is the CEO of Rosneft Igor Sechin sanctioned?"), await screenSanctions("", "the chairman of Rosneft Igor Sechin")]) {
    assert.notEqual(r.verdict, "no_match", r.reason);
  }
});
