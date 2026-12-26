import { test } from "node:test";
import assert from "node:assert/strict";
import { filingAsk } from "../src/filings";

test("a filing asked by company, ticker and filing day is read as such", () => {
  const ask = filingAsk("Trying to match a data vendor to EDGAR. QuantumScape Corp (QS) submitted a 10-Q on July 28, 2023. Which reporting period end does it carry on EDGAR?");
  assert.deepEqual(ask, { company: "QuantumScape Corp", form: "10-Q", since: "2023-07-28", until: "2023-07-28", latest: false });
});
