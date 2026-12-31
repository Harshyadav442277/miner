import { malformedWallet, MISSION_ROUTES } from "../src/mission-routes";
import { test } from "node:test";
import assert from "node:assert/strict";
import { changeAsk, changeOutcome, policyAsk } from "../src/eventfacts";
import { quakeAsk } from "../src/eventrecords";
import { amendmentAsked } from "../src/filings";
import { indicatorsAsked } from "../src/macro";
import { phaseTrialsAsked, phaseTrialsAnswer } from "../src/phase-trials";
import { paperTitle } from "../src/papers";
import { exactFirst, sanctionsAnswer, sanctionsSentence } from "../src/sanctions-answer";
import { askedSwap } from "../src/swap-ask";
import type { Trial } from "../src/trial-record";

// Cases from a peer review of 31 December, each with one that must not match.
test("an ECB level asked exactly is a level", () => {
  assert.equal(policyAsk("Was the ECB deposit facility rate exactly 3.75% on June 12 2024?")!.op, "=");
  assert.equal(policyAsk("Was the ECB deposit facility rate 3.75% on June 12 2024?"), null);
});

test("an amendment is asked only when the words say so", () => {
  assert.equal(amendmentAsked("10-K", "Did IBM file a 10-K amendment in 2024?"), true);
  assert.equal(amendmentAsked("10-Q", "Has Tesla filed an amended 10-Q this year?"), true);
  assert.equal(amendmentAsked("10-K", "Did IBM file a 10-K in 2024, and was there any amendment?"), false);
  assert.equal(amendmentAsked("10-K", "Did IBM file a 10-K after the amendment to its bylaws?"), false);
});

test("trial questions keep their phase however it is asked", () => {
  assert.deepEqual(phaseTrialsAsked("phase 3 trials of lecanemab for Alzheimer disease")!.phases, ["3"]);
  assert.deepEqual(phaseTrialsAsked("Which phase two trials tested lecanemab for Alzheimer disease?")!.phases, ["2"]);
  assert.equal(phaseTrialsAsked("Can you list phase III studies testing donanemab in early Alzheimer disease?")!.phases[0], "3");
  assert.equal(phaseTrialsAsked("List phase 3 trials of lecanemab for Alzheimer disease including their NCT IDs.")!.words, "lecanemab Alzheimer disease");
  assert.equal(phaseTrialsAsked("phases of the moon and trials of patience"), null);
});

test("a trial that does not name the drug is not listed for it", () => {
  const trial = (id: string, title: string, drug: string): Trial => ({ id, title, acronym: null, phase: "Phase 3", status: "completed", conditions: ["Alzheimer disease"], interventions: [drug], sponsor: "x", results_posted: false } as unknown as Trial);
  const got = phaseTrialsAnswer("s", { words: "donanemab Alzheimer", phases: ["3"], status: null }, 2, [trial("NCT1", "Tributyrin in Alzheimer", "tributyrin"), trial("NCT2", "Donanemab in early Alzheimer", "donanemab")]);
  assert.deepEqual(got.trials.map((t) => t.id), ["NCT2"]);
});

test("the entry spelt as asked leads, and a near spelling says it is not exact", () => {
  const hit = (name: string, score: number) => ({ list: "OFAC SDN", name, matched_name: name, score, type: "entity" });
  assert.equal(exactFirst([hit("BANK MELLI IRAN ZAO", 1), hit("BANK MELLI IRAN", 1)], "Bank Melli Iran")[0]!.name, "BANK MELLI IRAN");
  const body = (subject: string, score: number) => ({ verdict: "match", subject, matches: [hit("BANK MELLI IRAN ZAO", score)] });
  assert.match(sanctionsSentence(body("BANK MELLI IRANX", 0.987))!, /not an exact match/);
  assert.doesNotMatch(sanctionsSentence(body("Bank Melli Iran ZAO", 1))!, /not an exact match/);
});

test("a quake anywhere needs no place, and a place still wins over 'anywhere'", () => {
  assert.equal(quakeAsk("Did a magnitude 8 or larger earthquake occur worldwide on March 11, 2011?")!.place, "");
  assert.equal(quakeAsk("Did a magnitude 7 or greater earthquake hit anywhere in Japan in 2024?")!.place, "Japan");
  assert.equal(quakeAsk("Did a magnitude 7 or greater earthquake happen in 2024?"), null);
});

test("growth of an economy is GDP growth, and a paper title stops before the question about its DOI", () => {
  assert.deepEqual(indicatorsAsked("How fast did Brazil's economy grow in 2021?"), ["gdp_growth"]);
  assert.deepEqual(indicatorsAsked("Is the economy class fare rising?"), []);
  assert.equal(paperTitle("Who wrote Attention Is All You Need and what is its DOI?"), "Attention Is All You Need");
});

test("an amount sold is read when the token bought is named first", () => {
  const ask = askedSwap("How much ETH can I get selling 120 USDC on Base?", "", "", "", "", "");
  assert.deepEqual("problem" in ask ? ask : [ask.from, ask.to, ask.amount, ask.chain], ["USDC", "WETH", "120", "base"]);
  assert.equal(("problem" in askedSwap("How much ETH do I need to sell to get 120 USDC?", "", "", "", "", "") ), true);
});

test("an ECB decision asked by its month is read from the table", () => {
  const rows = [{ date: "2024-09-18", dfr: 3.5, mro: 3.65 }, { date: "2024-06-12", dfr: 3.75, mro: 4.25 }, { date: "2023-09-20", dfr: 4, mro: 4.5 }];
  const ask = (q: string) => changeOutcome(changeAsk(q)!, rows, "2026-12-31");
  assert.equal(ask("Did the ECB raise its deposit rate in June 2024?")!.yes, false);
  assert.match(ask("Did the ECB raise its deposit rate in June 2024?")!.reason, /lowered from 4.00% to 3.75%/);
  assert.equal(ask("Did the ECB cut its deposit rate in June 2024?")!.yes, true);
  assert.equal(ask("Did the ECB cut its deposit rate in July 2024?")!.yes, false);
  assert.equal(changeOutcome(changeAsk("Did the ECB cut rates in December 2026?")!, rows, "2026-12-03"), null);
  assert.equal(changeAsk("Will rates fall in June 2024?"), null);
});

test("a malformed wallet is caught in a parameter or the question, and an address or a hash is not", () => {
  const good = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96";
  assert.equal(malformedWallet("", "", "0xZZinvalid"), "0xZZinvalid");
  assert.equal(malformedWallet("Screen wallet 0x1234abcd for me", ""), "0x1234abcd");
  assert.equal(malformedWallet("", "Sberbank", "0x12345"), "0x12345");
  assert.equal(malformedWallet(`Is ${good} listed? tx 0x${"a".repeat(64)}`, good), null);
  assert.equal(malformedWallet("Is 0x Labs sanctioned?", "0x Labs"), null);
});

test("a 64-digit value sent as the wallet is not taken for a transaction hash", () => {
  const hash = `0x${"a".repeat(64)}`;
  assert.equal(malformedWallet("", "Acme Bakery", hash), hash);
  assert.equal(malformedWallet(`Screen Acme Bakery, paid in ${hash}`, "Acme Bakery"), null);
});

test("an unreadable wallet parameter is not cleared by a clean address written in the question", async () => {
  const sent: Record<string, string> = { name: "Acme Bakery", wallet: "notawallet" };
  const r = (await MISSION_ROUTES["/sanctions-screen"]!.run("Screen Acme Bakery and wallet 0x742d35Cc6634C0532925a3b844Bc454e4438f44e", (...n) => sent[n[0]!] ?? "")) as { verdict: string };
  assert.equal(r.verdict, "unknown");
  // The control: an unread list also answers "unknown", so a clean whole address has to be cleared.
  sent.wallet = "0x742d35Cc6634C0532925a3b844Bc454e4438f44e";
  const clean = (await MISSION_ROUTES["/sanctions-screen"]!.run("", (...n) => sent[n[0]!] ?? "")) as { verdict: string };
  assert.equal(clean.verdict, "no_match");
});

test("only a wallet value that is one whole address can be cleared", async () => {
  const a = "0x742d35Cc6634C0532925a3b844Bc454e4438f44e";
  const verdict = async (wallet: string) => {
    const sent: Record<string, string> = { name: "Acme Bakery", wallet };
    return ((await MISSION_ROUTES["/sanctions-screen"]!.run("", (...n) => sent[n[0]!] ?? "")) as { verdict: string }).verdict;
  };
  assert.equal(await verdict(a), "no_match");
  for (const wallet of [`${a}.junk`, `${a}/${a}`, `junk-${a}`, `${a}+x`]) assert.equal(await verdict(wallet), "unknown", wallet);
});

test("the sentence, the matches and the closest entry name the same lead", () => {
  const hit = (id: string, name: string, matched: string) => ({ list: "OFAC SDN", id, name, matched_name: matched, score: 1, type: "entity" });
  const got = sanctionsAnswer({ matched: true, verdict: "match", subject: "Bank Melli Iran", name: "Bank Melli Iran", checked_at: "2026-12-31T00:00:00Z",
    matches: [hit("25419", "MB BANK", "BANK MELLI IRAN ZAO"), hit("25578", "BANK MELLI IRAN", "BANK MELLI IRAN")], closest: hit("25419", "MB BANK", "BANK MELLI IRAN ZAO") }) as { answer: string; matches: { id: string }[]; closest: { name: string } };
  assert.equal(got.matches[0]!.id, "25578");
  assert.match(got.answer, /reference 25578/);
  assert.equal(got.closest.name, "BANK MELLI IRAN");
});

