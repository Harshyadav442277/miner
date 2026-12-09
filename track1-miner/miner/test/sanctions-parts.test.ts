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
  entity("sm1", "LLC SMITH"), entity("sb1", "PJSC SBERBANK"),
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

for (const [text, listed] of described) {
  test(`a listed party with words around its name is not cleared: ${text}`, async () => {
    for (const r of [await screenSanctions("", text), await screenSanctions(text)]) {
      assert.ok(r.verdict === "match" || r.verdict === "possible_match", `${r.verdict} for "${r.subject}": ${r.reason}`);
      assert.match(r.matches.map((m) => m.name).join(" "), listed);
    }
  });
}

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
    for (const r of [await screenSanctions("", text), await screenSanctions(text)]) {
      assert.doesNotMatch(r.reason, /^Possible match, not a clearance/, `${text} -> ${r.verdict} "${r.subject}" ${r.matches[0]?.name ?? ""}`);
    }
  }
});

test("the parts of a request: names apart from the words around them, at most six", () => {
  assert.deepEqual(nameParts("Russian oligarch Roman Abramovich").map((p) => p.name), ["Russian", "Roman Abramovich"]);
  assert.deepEqual(nameParts("President Lukashenko"), [{ name: "Lukashenko", titled: true }]);
  assert.deepEqual(nameParts("North Korea's Kim Jong Un").map((p) => p.name), ["Kim Jong Un"]);
  // Short lowercase words are part of a name, and a name with capitals is not read without its first words.
  assert.deepEqual(nameParts("Mohammed bin Salman Al Saud").map((p) => p.name), ["Mohammed bin Salman Al Saud"]);
  assert.deepEqual(nameParts("Ivan Sergeyevich Petrov").map((p) => p.name), ["Ivan Sergeyevich Petrov"]);
  assert.deepEqual(nameParts("Igor Sechin, CEO of Rosneft").map((p) => p.name), ["Igor Sechin", "CEO of Rosneft"]);
  assert.deepEqual(nameParts("Is Belarusian president Lukashenko sanctioned?").map((p) => p.name), ["Belarusian", "Lukashenko"]);
  // A whole lowercase request has no capitals to tell a name from a word around it.
  assert.deepEqual(nameParts("russian oligarch roman abramovich").map((p) => p.name), ["oligarch roman abramovich", "roman abramovich"]);
  assert.ok(nameParts("A B C D E F G H I J K L M N O P Q R S T U V W X Y Z ".repeat(3)).length <= 6);
});
