import { test } from "node:test";
import assert from "node:assert/strict";
import { currentFactSourced } from "../src/currentfacts";
import { findEventWinner } from "../src/eventwinner";
import { predicts, rateAsked, rateAnswer, saysNothing, yearPriceAnswer } from "../src/web-records";

// Production 2026-12-08 (docs/evidence/four-routes-2026-12-08): PostgreSQL 14's end of life was served as 31 December 2024; the
// Fed and ECB decisions were headlines; "price of bitcoin in 2020" was an unrelated headline; the 2026 F1 champion was a garble.

const NOW = new Date("2026-12-08T06:00:00Z");

function serve(t: { after(f: () => void): void }, route: (url: string) => unknown): void {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    const body = route(String(input));
    if (body === undefined) return new Response("", { status: 404 });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
}

test("an end-of-life question is answered from the version's own record", async (t) => {
  serve(t, (u) => u.endsWith("/postgresql.json") ? [{ cycle: "15", releaseDate: "2022-10-13", eol: "2027-11-11" }, { cycle: "14", releaseDate: "2021-09-30", eol: "2026-11-12" }]
    : u.endsWith("/python.json") ? [{ cycle: "3.9", releaseDate: "2020-10-05", eol: "2025-10-31" }] : undefined);
  const pg = await currentFactSourced("When does PostgreSQL 14 reach end of life?");
  assert.match(pg!.text, /PostgreSQL 14 reached end of life on 12 November 2026/);
  const py = await currentFactSourced("Is Python 3.9 still supported?");
  assert.match(py!.text, /No: Python 3\.9 reached end of life on 31 October 2025/);
  const later = await currentFactSourced("What is the end of life date for PostgreSQL 15?");
  assert.match(later!.text, /PostgreSQL 15 reaches end of life on 11 November 2027/);
});

test("a rate-decision question names the central bank asked, and a news or forecast question does not", () => {
  assert.equal(rateAsked("What did the Federal Reserve decide at its last meeting?"), "US");
  assert.equal(rateAsked("What did the European Central Bank decide at its last meeting?"), "EA");
  assert.equal(rateAsked("What is the current interest rate of the ECB?"), "EA");
  for (const q of ["What is the latest news on the Fed's rate decision?", "Will the Fed cut rates next month?", "What was the Fed rate in 2008?",
    "Who is the chair of the Federal Reserve?", "Why did the ECB raise rates?", "What is the ECB euro reference rate for the dollar?"]) {
    assert.equal(rateAsked(q), null, q);
  }
});

test("the Fed answer states the range in force and the change that set it", async (t) => {
  const day = (effectiveDate: string, from: number) => ({ effectiveDate, targetRateFrom: from, targetRateTo: from + 0.25, percentRate: from + 0.13 });
  serve(t, (u) => u.includes("effr/last/") ? { refRates: [day("2026-12-04", 3.75), day("2026-09-17", 3.75), day("2026-09-16", 3.5)] } : undefined);
  const a = await rateAnswer("US");
  assert.match(a!.text, /^The Federal Reserve's federal funds target range is 3\.75% to 4\.00%, raised from 3\.50% to 3\.75% as of 17 September 2026\./);
});

test("the ECB answer states the rates in force and the last change", async (t) => {
  const csv = (v: Array<[string, number]>) => `KEY,TIME_PERIOD,OBS_VALUE\n${v.map(([d, x]) => `K,${d},${x}`).join("\n")}`;
  serve(t, (u) => u.includes("B.U2.EUR.4F.KR.DFR.LEV") ? csv([["2026-06-17", 2.25], ["2026-09-16", 2.5]])
    : u.includes("B.U2.EUR.4F.KR.MRR_FR.LEV") ? csv([["2026-06-17", 2.4], ["2026-09-16", 2.65]]) : undefined);
  const a = await rateAnswer("EA");
  assert.match(a!.text, /^The ECB deposit facility rate is 2\.50%, raised from 2\.25% with effect from 16 September 2026\./);
  assert.match(a!.text, /main refinancing rate is 2\.65%/);
});

test("the ECB rate in force is still stated when the history of changes does not answer", async (t) => {
  // On the preview of 2026-12-08 the change series timed out from Vercel and the question fell back to headlines.
  serve(t, (u) => u.includes("D.U2.EUR.4F.KR.DFR.LEV") ? "KEY,TIME_PERIOD,OBS_VALUE\nK,2026-12-07,2.5" : undefined);
  const a = await rateAnswer("EA");
  assert.match(a!.text, /^The ECB deposit facility rate is 2\.50% as of 7 December 2026\./);
});

test("a coin's price in a past year is that year's open, close and range, not today's price or a headline", async (t) => {
  const row = (ms: number, o: number, h: number, l: number, c: number) => ({ timestamp: String(ms / 1000), open: String(o), high: String(h), low: String(l), close: String(c) });
  serve(t, (u) => u.includes("/ohlc/btcusd/") ? { data: { ohlc: [row(Date.UTC(2020, 0, 1), 7160, 7200, 6900, 7170), row(Date.UTC(2020, 2, 13), 5800, 5900, 3850, 5600),
    row(Date.UTC(2020, 11, 31), 28800, 29300, 28000, 28990)] } } : undefined);
  const a = await yearPriceAnswer("What was the price of bitcoin in 2020?", NOW);
  assert.match(a!.text, /In 2020, Bitcoin \(BTC\) traded between \$3,850 and \$29,300 on Bitstamp, opening the year at \$7,160 and closing it at \$28,990/);
  assert.equal(await yearPriceAnswer("What is the price of bitcoin?", NOW), null);
  assert.equal(await yearPriceAnswer("What will bitcoin's price be in 2030?", NOW), null);
});

test("the 2026 Formula 1 drivers' champion is read from the season's record", async (t) => {
  serve(t, (u) => {
    const p = new URL(u).searchParams;
    if (p.get("action") === "wbsearchentities") return { search: /formula one world championship/i.test(p.get("search")!) ? [{ id: "Q1", label: "2026 Formula One World Championship" }] : [] };
    const claim = (id: string, klass: string) => ({ mainsnak: { datavalue: { value: { id } } }, qualifiers: { P2094: [{ datavalue: { value: { id: klass } } }] } });
    if (p.get("ids") === "Q1") return { entities: { Q1: { id: "Q1", labels: { en: { value: "2026 Formula One World Championship" } },
      claims: { P1346: [claim("Q2", "Q4"), claim("Q3", "Q5")], P582: [{ mainsnak: { datavalue: { value: { time: "+2026-12-06T00:00:00Z" } } } }] } } } };
    const names: Record<string, string> = { Q2: "Andrea Kimi Antonelli", Q3: "Mercedes F1 Team", Q4: "Formula One World Drivers' Championship", Q5: "Formula One World Constructors' Championship" };
    return { entities: Object.fromEntries(p.get("ids")!.split("|").map((i) => [i, { id: i, labels: { en: { value: names[i] } } }])) };
  });
  const w = await findEventWinner("Who won the 2026 Formula 1 drivers championship?", NOW);
  assert.deepEqual(w?.winners, ["Andrea Kimi Antonelli"]);
  assert.match(w!.event, /drivers' title/);
});

test("a yes, a no or a bare 'will' about the future is a prediction; a reported plan is not", () => {
  assert.equal(predicts("Yes, Apple will release a foldable iPhone."), true);
  assert.equal(predicts("Apple will release a foldable iPhone next year."), true);
  assert.equal(predicts("Apple is reported to be planning a foldable iPhone."), false);
  assert.equal(predicts("Analysts expect the Fed will hold rates."), false);
});

test("a sentence that only says the sources do not have it is not an answer", () => {
  for (const s of ["The sources do not state the specific opening hours of the Louvre.",
    "Apple is testing a Duo feature and repair parts are running dry, but no release is mentioned."]) assert.equal(saysNothing(s), true, s);
  assert.equal(saysNothing("Democrats won control of the House in the 2026 US midterm elections."), false);
  assert.equal(saysNothing("The FDA has not approved MK-2870."), false);
});
