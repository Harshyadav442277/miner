import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldNames, namedFieldValues } from "../src/content";

test("a field's value is the one written beside its words", () => {
  const list = "Fictional packing list PL-61: carrier chargeable weight 900 kg; container gross 840 kg; net goods weight 720 kg; container tare 120 kg. Loading verified.";
  assert.deepEqual(fieldNames("net goods weight and container tare, both in kg"), ["net goods weight", "container tare"]);
  assert.deepEqual(namedFieldValues(["net goods weight", "container tare"], list), ["720 kg", "120 kg"]);
  const booking = "Booking ref HT-5521. Harbour View Hotel, 2 nights from 4 January 2027, total EUR 248.00, free cancellation until 1 January 2027.";
  assert.deepEqual(namedFieldValues(["hotel", "total", "cancellation deadline"], booking), ["Harbour View Hotel", "EUR 248.00", "1 January 2027"]);
});
