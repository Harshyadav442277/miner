/**
 * Parts of a question that production left out or got wrong when 202 real network questions were replayed on
 * 26 December 2026: the unit, the side a win is asked of, a goals market, the count, the dates, the city. Offline.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { askedSubunit, verifyOnchainMetric } from "../src/onchain-metric";
import { gamesFrom, pickGame, subject } from "../src/scoreboard";
import { fromGame, goalsCondition } from "../src/eventoutcome";
import { askedSentence, namesRecord } from "../src/registry";
import { rateText } from "../src/hashprice";
import { eventContext } from "../src/event-context";
import { searchTopic } from "../src/papers";
import { monitorFilings } from "../src/filings";

const game = (league: string, date: string, a: [string, string, number], b: [string, string, number]) => gamesFrom(league, { events: [{
  id: `${a[0]}-${b[0]}`, date, status: { type: { name: "STATUS_FULL_TIME", completed: true } }, competitions: [{ competitors: [a, b].map(([displayName, shortDisplayName, score], i) =>
    ({ score: String(score), winner: i === 0 ? a[2] > b[2] : b[2] > a[2], team: { displayName, shortDisplayName, abbreviation: "" } })) }] }] })[0]!;
const bremen = game("soccer/ger.1", "2023-08-18T18:30Z", ["Werder Bremen", "Bremen", 0], ["Bayern Munich", "Bayern", 4]);
const seraing = game("soccer/bel.1", "2022-09-10T16:15Z", ["RFC Seraing", "RFC Seraing", 0], ["Club Brugge", "Club Brugge", 2]);

test("a balance asked in gwei or wei is given in that unit, with the raw value unchanged", async (t) => {
  assert.equal(askedSubunit("What was the ETH balance in gwei of 0xabc on Base at block 38000000?"), "gwei");
  assert.equal(askedSubunit("How many wei does 0xabc hold?"), "wei");
  assert.equal(askedSubunit("What is the ETH balance of 0xabc?"), null);
  assert.equal(askedSubunit("Base fee was 3 gwei; what is the ETH balance of 0xabc?"), null);
  const original = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    const { id, method } = JSON.parse(init.body) as { id: number; method: string };
    return Response.json({ jsonrpc: "2.0", id, result: method === "eth_blockNumber" ? "0x4800000" : `0x${73699981170208054n.toString(16)}` });
  }) as unknown as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const ask = (unit: string) => verifyOnchainMetric(`What was the ETH balance${unit} of 0xd8da6bf26964af9d7eed9e03e53415d37aa96045 on Base at block 38000000?`);
  const g = await ask(" in gwei");
  assert.deepEqual([g.value, g.unit, g.value_raw], ["73699981.170208054", "gwei", "73699981170208054"]);
  assert.match(g.reason, /ETH balance at block 38,000,000 on Base is 73,699,981\.17\d* gwei \(exact: 73699981\.170208054\)/);
  const e = await ask("");
  assert.deepEqual([e.value, e.unit], ["0.073699981170208054", "ETH"]);
});

test("the side named again before the verb is the side asked about: Bayern's 4-0 win was answered No", () => {
  const q = "Was the 1. Fußball-Bundesliga game between SV Werder Bremen and FC Bayern München on 18 August 2023 a case where FC Bayern München wins this match outright at full time?";
  assert.equal(subject(q, bremen)?.name, "Bayern Munich");
  assert.equal(fromGame(q, bremen).outcome, "Yes");
  assert.equal(fromGame(q.replace("FC Bayern München wins", "SV Werder Bremen wins"), bremen).outcome, "No");
  assert.equal(fromGame("Did Werder Bremen beat Bayern Munich on 18 August 2023?", bremen).outcome, "No");
  assert.equal(fromGame("Did Bayern Munich beat Werder Bremen on 18 August 2023?", bremen).outcome, "Yes");
  assert.equal(fromGame("Did Bayern Munich win against Werder Bremen on 18 August 2023?", bremen).outcome, "Yes");
});

test("a goals market is settled on the goals, and Seraing is RFC Seraing only beside its opponent", () => {
  const q = "Resolve this market: Seraing v Club Brugge, Belgian Pro League, 2022-09-10. Outcome to settle: both teams score. YES or NO?";
  assert.equal(pickGame(q, [seraing, bremen], "2022-09-10")?.id, seraing.id);
  const r = fromGame(q, seraing);
  assert.equal(r.outcome, "No");
  assert.match(r.reason, /^No, not both teams scored: Club Brugge beat RFC Seraing 2–0 on 2022-09-10/);
  assert.equal(goalsCondition("Did Werder Bremen vs Bayern have over 2.5 goals?", bremen)?.yes, true);
  assert.equal(goalsCondition("Did Werder Bremen vs Bayern have under 2.5 goals?", bremen)?.yes, false);
  assert.equal(goalsCondition("Did Bayern win by more than 2 goals?", bremen), null, "a margin is not a total");
  assert.equal(goalsCondition("What was the final score of Bremen vs Bayern?", bremen), null);
  assert.equal(pickGame("What happened in Seraing on 2022-09-10?", [seraing], "2022-09-10"), null, "a town alone is not the match");
});

test("the register entry and the city are given when asked", () => {
  const ask = (q: string) => askedSentence(q, "H&P Holding Oy", "Mannerheimintie 1, Helsinki, 00100, FI", null, "FI", null, "3496260-3", "Finnish Patent and Registration Office",
    "743700GJDANDFF21PR12", null, "Helsinki");
  assert.match(ask("H&P Holding Oy, Finland: company number, registered city and current status, please."), /company number is 3496260-3 .*registered address is in Helsinki/);
  assert.match(ask("Look up the official corporate registration and GLEIF LEI for H&P Holding Oy."), /company number is 3496260-3.*its LEI is 743700GJDANDFF21PR12/);
  assert.doesNotMatch(ask("What is the LEI of H&P Holding Oy?"), /Helsinki|3496260/);
});

test("a register record with the very name asked is that company, whatever words the name is made of", () => {
  const record = (name: string) => ({ attributes: { entity: { legalName: { name } } } }) as unknown as Parameters<typeof namesRecord>[1];
  assert.equal(namesRecord("H&P Holding Oy", record("H&P Holding Oy")), true);
  assert.equal(namesRecord("H&P Holding Oy", record("H&M Holding Oy")), false);
  assert.equal(namesRecord("H&P Holding Oy", record("H&P Holding AB")), false);
});

test("a trial question that several registered studies fit says how many and where they stand", async (t) => {
  const study = (nctId: string, overallStatus: string) => ({ protocolSection: { identificationModule: { nctId, briefTitle: `Study ${nctId}` }, statusModule: { overallStatus } } });
  const original = globalThis.fetch;
  globalThis.fetch = (async () => Response.json({ totalCount: 3, studies: [study("NCT01946204", "ACTIVE_NOT_RECRUITING"), study("NCT02031666", "COMPLETED"), study("NCT01790126", "COMPLETED")] })) as unknown as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const c = await eventContext("Will Aragon Pharmaceuticals' apalutamide trial conclude?", new Date("2026-12-26T00:00:00Z"));
  assert.equal(c?.yes, undefined, "two completed studies out of three do not settle the one asked");
  assert.match(c!.reason, /^Not settled here: ClinicalTrials\.gov lists 3 studies sponsored by or with Aragon Pharmaceuticals for "apalutamide": 2 completed, 1 active not recruiting, and the question does not say which one\./);
});

test("a question put after a paper's title is not part of the title", () => {
  assert.equal(searchTopic("Deep Residual Learning for Image Recognition: who is the first author?"), searchTopic("Deep Residual Learning for Image Recognition"));
  assert.match(searchTopic("Deep Residual Learning for Image Recognition: A Survey") ?? "", /Survey/);
});

test("a hashprice past a double's precision is not printed to the cent", () => {
  assert.equal(rateText(46911.4321), "46,911.43");
  assert.equal(rateText(100582838058471690000), "about 100,582,838,100,000,000,000");
});

test("filings: how many is a number, which and when lists the dates, and a period alone is not answered No", async (t) => {
  const now = new Date("2026-12-26T08:00:00Z");
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    if (u.endsWith("company_tickers.json")) {
      return Response.json(Object.fromEntries(Array.from({ length: 1_001 }, (_, i) => [String(i), i === 0
        ? { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." } : { cik_str: 9_000_000 + i, ticker: `X${i}`, title: `Filler Holdings ${i}` }])));
    }
    if (u.includes("/submissions/")) {
      return Response.json({ name: "Apple Inc.", tickers: ["AAPL"], filings: { recent: {
        form: ["8-K", "8-K", "10-K"], filingDate: ["2026-10-29", "2026-09-03", "2024-11-01"],
        acceptanceDateTime: ["2026-10-29T20:30:00.000Z", "2026-09-03T20:30:00.000Z", "2024-11-01T10:01:00.000Z"],
        accessionNumber: ["0000320193-26-000095", "0000320193-26-000090", "0000320193-24-000123"], reportDate: ["2026-10-29", "2026-09-02", "2024-09-28"],
        items: ["2.02,9.01", "8.01", ""], primaryDocument: ["a.htm", "b.htm", "c.htm"],
      } } });
    }
    return Response.json({ units: { USD: [] } });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const ask = async (q: string, entity = "", period = "") => (await monitorFilings(q, entity, period, now)).reason;
  assert.match(await ask("How many SEC EDGAR 10-K filings did Apple (AAPL) file in 2024?"), /^Apple Inc\. has filed 1 10-K between 2024-01-01 and 2024-12-31; it was filed on 2024-11-01/);
  assert.match(await ask("Apple Inc (AAPL) submitted a 10-K on November 1, 2024. Which reporting period end does it carry on EDGAR?"), /^Apple Inc\.'s 10-K was filed on 2024-11-01.*for the period ended 2024-09-28/);
  assert.match(await ask("How many 8-K filings did Apple file with the SEC?"), /^Apple Inc\. has filed 2 8-Ks since 2024-11-01/);
  const which = await ask("Which 8-K filings has Apple made in the last 12 months, including any Item 1.05 cybersecurity incident filing? Give filing dates.");
  assert.match(which, /^Apple Inc\. has filed 2 8-Ks since 2025-12-26: 2026-10-29, 2026-09-03; none of them reports item 1\.05/);
  assert.equal(which.match(/2026-09-03/g)?.length, 1, "the dates are said once");
});
