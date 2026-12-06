import { test } from "node:test";
import assert from "node:assert/strict";
import { rankRecords, registrySubject } from "../src/registry";

// Held-out 2026-12-06: "Look up BP p.l.c." read the name "BP p" (the dots of p.l.c. ended the name) and returned the Belgian company
// "P & Bp" (H129); "Nestlé S.A. company registration" read no subject at all because the accented letter broke the name pattern (H131).

test("a name written with dotted abbreviations is read whole (H129)", () => {
  assert.match(registrySubject("Look up BP p.l.c.").name, /^BP p\.l\.c\.?$/);
  assert.match(registrySubject("Tell me about Rolls-Royce Holdings plc.").name, /^Rolls-Royce Holdings plc\.?$/);
  assert.equal(registrySubject("Look up Volkswagen AG").name, "Volkswagen AG");
  // A sentence stop after the name still ends it.
  assert.equal(registrySubject("Look up Barclays PLC.").name, "Barclays PLC");
});

test("a capitalised name with an accented letter that ends in a legal form is a company (H131)", () => {
  assert.equal(registrySubject("Nestlé S.A. company registration").name, "Nestlé S.A.");
  assert.equal(registrySubject("Is Société Générale S.A. a registered company?").name, "Société Générale S.A.");
  assert.equal(registrySubject("Düsseldorf Holding GmbH registry entry").name, "Düsseldorf Holding GmbH");
});

test("BP p.l.c. matches the register's 'BP P.L.C.' and not an unrelated 'P & Bp' (H129)", () => {
  const rec = (name: string): Parameters<typeof rankRecords>[1][number] => ({
    id: name, attributes: { lei: name, entity: { legalName: { name }, legalAddress: {}, status: "ACTIVE", category: "GENERAL" }, registration: { status: "ISSUED" } },
  });
  const ranked = rankRecords("BP p.l.c", [rec("P & Bp"), rec("BP P.L.C."), rec("BP CAPITAL MARKETS P.L.C.")]);
  assert.equal(ranked[0]?.attributes.entity.legalName.name, "BP P.L.C.");
  assert.ok(!ranked.some((r) => r.attributes.entity.legalName.name === "P & Bp"));
});
