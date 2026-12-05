import { test } from "node:test";
import assert from "node:assert/strict";
import {
  asksPrediction, bestMatch, coverage, datesAgree, directionConflict, foldCountries, relativeDayAsked, keywords, manifoldCandidates, namedWinner, names, namesEvent, numbers, polymarketCandidates, resolveEvent, stripVenueNote, titledEvent,
} from "../src/eventoutcome";

/** Trimmed from Gamma /public-search on 2026-09-12 ("Fed decision in September?"). */
const GAMMA = {
  events: [{
    title: "Fed decision in September?",
    markets: [
      { question: "Fed decreases interest rates by 50+ bps after September 2025 meeting?", closed: true, outcomes: "[\"Yes\", \"No\"]", outcomePrices: "[\"0\", \"1\"]", endDate: "2025-09-17T12:00:00Z" },
      { question: "Fed decreases interest rates by 25 bps after September 2025 meeting?", closed: true, outcomes: "[\"Yes\", \"No\"]", outcomePrices: "[\"1\", \"0\"]", endDate: "2025-09-17T12:00:00Z" },
      { question: "No change in Fed interest rates after September 2025 meeting?", closed: true, outcomes: "[\"Yes\", \"No\"]", outcomePrices: "[\"0\", \"1\"]", endDate: "2025-09-17T12:00:00Z" },
    ],
  }, {
    title: "Fed decision in October?",
    markets: [
      { question: "Fed decreases interest rates by 25 bps after October 2026 meeting?", closed: false, outcomes: "[\"Yes\", \"No\"]", outcomePrices: "[\"0.62\", \"0.38\"]", endDate: "2026-10-28T12:00:00Z" },
    ],
  }],
};

test("keywords drop boilerplate and fold synonyms, so 'cut' meets 'decreases'", () => {
  assert.deepEqual(keywords("Did the Fed cut rates? Resolve this market."), ["fed", "decrease", "rates"]);
  assert.deepEqual(keywords("Who won?"), ["win"]);
});

test("numbers are taken whole, so 25 is not found inside 2025", () => {
  assert.deepEqual(numbers("25 bps in 2025"), ["25", "2025"]);
  assert.deepEqual(numbers("no digits"), []);
});

test("a market missing a number the question names scores zero", () => {
  const q = "Did the Fed cut rates by 25 bps at its September 2025 meeting?";
  assert.equal(coverage(q, "Fed decreases interest rates by 50+ bps after September 2025 meeting?"), 0);
  assert.ok(coverage(q, "Fed decreases interest rates by 25 bps after September 2025 meeting?") >= 0.9);
});

test("every name in the question must be in the market: the Fed is not the ECB", () => {
  const q = "Did the Fed cut rates by 25 bps at its September 2025 meeting? Resolve this market.";
  assert.deepEqual(names(q), ["fed", "september"]);
  assert.deepEqual(names("did it rain"), []);
  // The live 2026-09-12 mis-settlement: seven of eight words matched, the central bank did not.
  assert.equal(coverage(q, "ECB Interest Rates: September 2025 Will the ECB announce a 25 bps decrease at the September meeting?"), 0);
  assert.ok(coverage("Did the Philadelphia Eagles win Super Bowl LIX?", "Super Bowl LIX: Will the Philadelphia Eagles win?") >= 0.9);
  // A market about someone else that merely mentions the fixture (live Gamma result, settled No).
  assert.equal(coverage("Did the Philadelphia Eagles win Super Bowl LIX?",
    "Will Rich Russo - Super Bowl LIX - Philadelphia Eagles vs. Kansas City Chiefs win Best Director for Sports at the 78th DGA Awards?"), 0);
});

test("Gamma settlement is read from closed plus a single outcome paying 1", () => {
  const c = polymarketCandidates(GAMMA);
  assert.equal(c.length, 4);
  assert.equal(c[1]?.settled, true);
  assert.equal(c[1]?.outcome, "Yes");
  assert.equal(c[3]?.settled, false);
  assert.equal(c[3]?.outcome, null);
  assert.deepEqual(polymarketCandidates({ events: [{ markets: [{ question: "x", closed: true, outcomes: "bad json" }] }] })[0]?.settled, false);
});

test("the right market in a mutually exclusive event is chosen, and its settlement read", () => {
  const best = bestMatch("Did the Fed cut rates by 25 bps at its September 2025 meeting? Resolve this market.", polymarketCandidates(GAMMA));
  assert.equal(best?.c.question, "Fed decreases interest rates by 25 bps after September 2025 meeting?");
  assert.equal(best?.c.outcome, "Yes");
});

test("a side-award market never answers who won the event itself (2026-10-21)", () => {
  // Production answered "Who won Super Bowl LIX?" with "Jalen Hurts won" from
  // the MVP market. The MVP market still answers a question that asks for it.
  const mvp = { venue: "Polymarket", question: "Will Jalen Hurts win Super Bowl LIX MVP?", context: "Super Bowl LIX MVP",
    settled: true, outcome: "Yes", closes: null } as Parameters<typeof bestMatch>[1][number];
  assert.equal(bestMatch("Who won Super Bowl LIX?", [mvp]), null);
  assert.equal(bestMatch("Who won the Super Bowl LIX MVP?", [mvp])?.c.question, mvp.question);
});

test("a hold question never settles against a cut market (verifier, 2026-09-12)", () => {
  const c = polymarketCandidates(GAMMA);
  for (const q of ["Did the Fed hold rates steady at its September 2025 meeting?", "Did the Fed keep rates unchanged at its September 2025 meeting?"]) {
    assert.equal(directionConflict(q, "Fed decreases interest rates by 25 bps after September 2025 meeting?"), true, q);
    const best = bestMatch(q, c);
    assert.equal(best?.c.question, "No change in Fed interest rates after September 2025 meeting?", q);
    assert.equal(best?.c.outcome, "No", q);
  }
  // A cut question is not matched to the no-change market either.
  assert.equal(coverage("Did the Fed cut rates at its September 2025 meeting?", "No change in Fed interest rates after September 2025 meeting?"), 0);
  assert.equal(directionConflict("Did the Eagles win Super Bowl LIX?", "Super Bowl LIX: Will the Eagles win?"), false);
});

test("an unsettled market is matched as unsettled, and a wrong year matches nothing", () => {
  const open = bestMatch("Will the Fed cut by 25 bps at the October 2026 meeting?", polymarketCandidates(GAMMA));
  assert.equal(open?.c.settled, false);
  assert.equal(bestMatch("Did the Fed cut by 25 bps in September 2024?", polymarketCandidates(GAMMA)), null);
});

test("Manifold binary markets are read; YES and NO are the only settlements", () => {
  const c = manifoldCandidates([
    { question: "Will X happen in 2025?", outcomeType: "BINARY", isResolved: true, resolution: "YES", closeTime: 1735689600000 },
    { question: "Will Y happen?", outcomeType: "BINARY", isResolved: true, resolution: "MKT" },
    { question: "Who wins Z?", outcomeType: "MULTIPLE_CHOICE", isResolved: true, resolution: "abc" },
  ]);
  assert.equal(c.length, 2);
  assert.equal(c[0]?.outcome, "Yes");
  assert.equal(c[1]?.settled, false);
});

test("a prediction or opinion request is recognised", () => {
  assert.equal(asksPrediction("Who do you think will win the election?"), true);
  assert.equal(asksPrediction("What are the odds of a Fed cut?"), true);
  assert.equal(asksPrediction("Did the Fed cut rates in September 2025?"), false);
  // Rank-loss report F9: the thing being resolved is not a request for a forecast.
  assert.equal(asksPrediction("Resolve this prediction market: who won the 2022 FIFA World Cup?"), false);
  assert.equal(asksPrediction("How did the prediction contract on the 2024 US election settle?"), false);
  assert.equal(asksPrediction("What is your prediction for the prediction market on the 2028 election?"), true);
});

test("an event must be named: a capitalised name after the first word, or a number", () => {
  assert.equal(namesEvent("Did the Fed cut rates?"), true);
  assert.equal(namesEvent("Did flight UA328 land on time?"), true);
  assert.equal(namesEvent("who won the election"), false);
  assert.equal(namesEvent("Who won the election?"), false);
});

test("predictions and unnamed events are refused without searching", async () => {
  const p = await resolveEvent("Who do you think will win the election?");
  assert.equal(p.error, "prediction_requested");
  for (const q of ["", "github.com", "who won the election"]) {
    const r = await resolveEvent(q);
    assert.equal(r.error, "no_event", q);
  }
});

test("(live) an answer never reports odds as an outcome", async () => {
  const r = await resolveEvent("Did the Fed cut rates by 25 bps at its September 2025 meeting? Resolve this market.");
  if (r.verdict === "unknown") return;
  // A settled Fed decision states the outcome first and may quote the rate range it moved between ("4.25%–4.50%"):
  // a level, not odds, so ranges are removed before looking for any other percentage or an odds word.
  if (r.verdict === "resolved") assert.match(r.reason, /^(Resolved )?(Yes|No): /);
  assert.doesNotMatch(r.reason.replace(/\d+(\.\d+)?%\s*[–-]\s*\d+(\.\d+)?%/g, ""), /\d+(\.\d+)?%|\b(probability|odds|chance)\b|implied/i);
});

test("a who-question is answered only by a market that names the winner", async () => {
  const { asksWho, namedWinner } = await import("../src/eventoutcome");
  assert.equal(asksWho("Resolve this prediction market: who won the 2022 FIFA World Cup?"), true);
  assert.equal(asksWho("Which team won Super Bowl LIX?"), true);
  assert.equal(asksWho("Did the Fed cut rates in September 2025?"), false);
  const base = { venue: "Manifold" as const, context: "", closes: null };
  assert.equal(namedWinner({ ...base, question: "Will a previous host of the FIFA World Cup win the 2022 FIFA World Cup?", settled: true, outcome: "Yes" }), null);
  assert.equal(namedWinner({ ...base, question: "Will Argentina win the 2022 FIFA World Cup?", settled: true, outcome: "Yes" }), "Argentina");
  assert.equal(namedWinner({ ...base, question: "Will Brazil win the 2022 FIFA World Cup?", settled: true, outcome: "No" }), null);
});


test("United States and US are one name, on either side (G243)", () => {
  const market = "Presidential Election Winner 2024 Will Donald Trump win the 2024 US Presidential Election?";
  assert.ok(coverage("Who won the 2024 United States presidential election?", market) >= 0.7);
  assert.ok(coverage("Who won the 2024 U.S. presidential election?", market) >= 0.7);
  assert.equal(foldCountries("the United Kingdom and the U.K."), "the UK and the UK");
  // Folding adds no match a missing name would have blocked: France is still not the US.
  assert.equal(coverage("Who won the 2024 French presidential election?", market), 0);
});

test("who won: the settled Yes market names the winner, the settled No market is passed over", () => {
  const c = (question: string, outcome: string) => ({ venue: "Polymarket", question, context: "Presidential Election Winner 2024",
    settled: true, outcome, closes: null }) as Parameters<typeof bestMatch>[1][number];
  const pool = [c("Will Kamala Harris win the 2024 US Presidential Election?", "No"), c("Will Donald Trump win the 2024 US Presidential Election?", "Yes")]
    .filter((x) => namedWinner(x) !== null);
  assert.equal(namedWinner(bestMatch("Who won the 2024 United States presidential election?", pool)!.c), "Donald Trump");
});

test("the venue note on a routed question is not searched as part of the event, even when cut off", () => {
  const event = "Israel x Iran ceasefire continues through November 15?";
  assert.equal(stripVenueNote(event + " (Polymarket market; resolves per its published rules)"), event);
  assert.equal(stripVenueNote(event + " (Polymarket market; resolves per its publi"), event);
  assert.equal(stripVenueNote(event), event);
  assert.equal(stripVenueNote("Did the Fed (FOMC) cut rates?"), "Did the Fed (FOMC) cut rates?");
});

test("titledEvent: a titled competition goes to its record, a match to the scoreboards (2026-12-03 audit)", () => {
  assert.equal(titledEvent("Did the Kansas City Chiefs win Super Bowl LX?"), true);
  assert.equal(titledEvent("Did Argentina win the 2022 FIFA World Cup final?"), true);
  assert.equal(titledEvent("Did Arsenal win their Premier League match yesterday?"), false);
  assert.equal(titledEvent("Did the Lakers win the game against the Celtics?"), false);
  assert.equal(titledEvent("Will the Chiefs win the Super Bowl?"), false, "a forecast is not a did-win question");
});

test("titledEvent: a dated question is one game on that day, left to the scoreboards (review, 2026-12-03)", () => {
  assert.equal(titledEvent("Did Manchester City win in the Premier League on 2026-11-29?"), false);
  assert.equal(titledEvent("Did Liverpool win the Premier League on December 1?"), false);
  assert.equal(titledEvent("Did the Lakers win last night in the NBA Cup?"), false);
  assert.equal(titledEvent("Did the Kansas City Chiefs win Super Bowl LX?"), true);
});

test("a question anchored to today only matches a market that closes around now (production audit 2026-12-05)", () => {
  const now = new Date("2026-12-05T18:00:00Z");
  const old = { venue: "Manifold" as const, question: "Will it rain in London tomorrow?", context: "", settled: true, outcome: "Yes", closes: "2023-04-02T00:00:00.000Z" };
  const live = { ...old, settled: false, outcome: null, closes: "2026-12-06T23:00:00.000Z" };
  const noClose = { ...old, closes: null };
  assert.equal(relativeDayAsked("Will it rain in London tomorrow?"), true);
  assert.equal(relativeDayAsked("Did the Fed cut rates in December 2024?"), false);
  assert.equal(datesAgree("Will it rain in London tomorrow?", old, now), false, "a settled market from 2023 is not tomorrow");
  assert.equal(datesAgree("Will it rain in London tomorrow?", noClose, now), false, "no closing time: the day cannot be shown to agree");
  assert.equal(datesAgree("Will it rain in London tomorrow?", live, now), true);
  assert.equal(datesAgree("Did the Fed cut rates in December 2024?", old, now), true, "a question with a stated date is not filtered");
});
