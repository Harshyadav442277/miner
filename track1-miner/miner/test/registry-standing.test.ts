import assert from "node:assert/strict";
import { test } from "node:test";
import { registryIntentFields } from "../src/intent-fields";
import { askedSentence, proceeding, recordCurrent, type RegistryResult } from "../src/registry";

type Rec = Parameters<typeof proceeding>[0];
// The shape GLEIF gave for Carillion plc on 2026-12-25.
const rec = (status: string, updated: string, events: object[] = []) => ({ id: "x", attributes: {
  entity: { legalName: { name: "CARILLION PLC" }, status: "ACTIVE", eventGroups: [{ events }] },
  registration: { status, lastUpdateDate: updated } } }) as unknown as Rec;
const now = new Date("2026-12-25T00:00:00Z");

test("a winding-up in the record's events is read, and a lapsed or old record is not current", () => {
  const c = rec("LAPSED", "2026-10-26T17:28:30Z", [{ effectiveDate: "2024-07-29T00:00:00Z", status: "IN_PROGRESS", type: "LIQUIDATION" }]);
  assert.deepEqual(proceeding(c), { type: "liquidation", status: "in progress", date: "2024-07-29" });
  assert.equal(recordCurrent(c, now), false);
  assert.equal(recordCurrent(rec("ISSUED", "2025-01-01T00:00:00Z"), now), false);
  assert.equal(recordCurrent(rec("ISSUED", "2026-10-01T00:00:00Z"), now), true);
});

test("active is never a confident yes from a record that is not kept up", () => {
  const of = (o: Partial<RegistryResult>) => registryIntentFields({ entity_status: "ACTIVE", ...o } as RegistryResult).active;
  assert.equal(of({ record_current: true }), true);
  assert.equal(of({ record_current: false }), null);
  assert.equal(of({ record_current: false, proceeding: { type: "liquidation", status: "in progress", date: null } }), false);
});

test("registered in another state is not denied: only the state of incorporation is read", () => {
  const ask = (q: string): string => askedSentence(q, "Tesla, Inc.", null, null, "US-TX", "TX");
  assert.match(ask("Is Tesla registered in California?"), /^Tesla, Inc\. is incorporated in Texas \(TX\), not California; whether it is also registered/);
  assert.match(ask("Is Tesla incorporated in California?"), /^No:/);
  assert.match(ask("Is Tesla registered in Texas?"), /^Yes:/);
});
