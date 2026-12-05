import { test } from "node:test";
import assert from "node:assert/strict";
import { altNames, lookupRegistry, rankRecords } from "../src/registry";

// The network asked these on 2026-11-30 and each answered not_found although GLEIF holds the company.

const record = (id: string, name: string, other: string[] = []) => ({
  id,
  attributes: {
    lei: id,
    entity: {
      legalName: { name }, otherNames: other.map((n) => ({ name: n })), legalAddress: { addressLines: ["1 Main St"], city: "X", country: "DE" },
      registeredAt: { id: "RA000250" }, registeredAs: "1", jurisdiction: "DE", category: "GENERAL",
      legalForm: { id: "8888", other: null }, status: "ACTIVE", creationDate: null,
    },
    registration: { status: "ISSUED" },
  },
});

test("other spellings: the bracketed legal name, the undotted legal form, then long forms", () => {
  assert.deepEqual(altNames("NEXT P.L.C.").slice(0, 1), ["NEXT PLC"]);
  assert.deepEqual(altNames("Kraken (Payward, Inc.)").slice(0, 2), ["Payward, Inc.", "Kraken"]);
  assert.ok(altNames("Siemens AG").includes("Siemens Aktiengesellschaft"));
  assert.deepEqual(altNames("Deutsche Bank"), []);
  assert.ok(!altNames("NEXT P.L.C.").includes("NEXT P.L.C."), "never the asked name itself");
});

test("a short Nordic legal form does not count as part of the name", () => {
  const found = rankRecords("Maersk", [record("R", "Rosenberg-Mærsk IVS"), record("M", "Maersk A/S")] as never);
  assert.deepEqual(found.map((r) => r.id), ["M"]);
});

function mock(t: { after: (f: () => void) => void }, answer: (u: string) => unknown[] | null): string[] {
  const original = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const u = decodeURIComponent(String(url));
    if (!u.includes("api.gleif.org") || u.includes("registration-authorities") || u.includes("parent")) return new Response("", { status: 404 });
    asked.push(u);
    const data = answer(u);
    return data ? Response.json({ data }) : new Response("", { status: 404 });
  }) as typeof globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  return asked;
}

test("a company asked as 'Brand (Legal Name)' is found by its legal name", async (t) => {
  mock(t, (u) => u.includes("legalName]=Payward, Inc.") ? [record("PAY", "PAYWARD, INC.")] : [record("J", "Pruvations Inc 401K Inc")]);
  const r = await lookupRegistry("", "Kraken (Payward, Inc.)", "", "DE");
  assert.equal(r.verdict, "found", r.reason);
  assert.equal(r.lei, "PAY");
});

test("a dotted legal form is searched without its dots", async (t) => {
  mock(t, (u) => u.includes("legalName]=NEXT PLC") ? [record("NX", "NEXT PLC")] : []);
  const r = await lookupRegistry("", "NEXT P.L.C.", "", "DE");
  assert.equal(r.verdict, "found", r.reason);
  assert.equal(r.lei, "NX");
});

test("a company filed under a name in another script is found by full text and its other name", async (t) => {
  const asked = mock(t, (u) => u.includes("fulltext]=") ? [record("HW", "华为技术有限公司", ["Huawei Technologies Co., Ltd."]), record("PH", "昕诺飞灯具（上海）有限公司", ["PHILIPS LIGHTING (SHANGHAI) CO., LTD."])]
    : u.includes("legalName]=") ? [record("J", "China BlueChemical Ltd.")] : []);
  const r = await lookupRegistry("", "Huawei Technologies Co., Ltd.", "", "DE");
  assert.equal(r.verdict, "found", r.reason);
  assert.equal(r.lei, "HW");
  assert.ok(asked.some((u) => u.includes("fulltext]=Huawei Technologies Co., Ltd.")));
});

test("full text never stands in for a different company", async (t) => {
  mock(t, (u) => u.includes("fulltext]=") ? [record("PH", "昕诺飞灯具（上海）有限公司", ["PHILIPS LIGHTING (SHANGHAI) CO., LTD."])] : []);
  const r = await lookupRegistry("", "Huawei Technologies Co., Ltd.", "", "DE");
  assert.equal(r.verdict, "not_found", r.reason);
});

test("a legal name in another script leads with the Latin name the register files beside it", async (t) => {
  mock(t, (u) => u.includes("fulltext]=") ? [record("HW", "华为技术有限公司", ["Huawei Technologies Co., Ltd."])] : []);
  const r = await lookupRegistry("", "Huawei Technologies Co., Ltd.", "", "DE");
  assert.match(r.reason, /^Huawei Technologies Co\., Ltd\. \(华为技术有限公司\) is active/);
});

test("a near name that ranks does not stop the search for the entity filed under another script (production audit 2026-12-05)", async (t) => {
  mock(t, (u) => u.includes("fulltext]=") ? [record("JP", "トヨタ自動車株式会社", ["Toyota Motor Corporation"]), record("MC", "TOYOTA MOTOR CREDIT CORPORATION")]
    : u.includes("legalName]=") ? [record("MC", "TOYOTA MOTOR CREDIT CORPORATION")] : []);
  const r = await lookupRegistry("", "Toyota Motor Corporation", "", "");
  assert.equal(r.verdict, "found", r.reason);
  assert.equal(r.lei, "JP", "the entity with the exact name under its other name, not the finance subsidiary");
});

test("a near name with no exact record is returned as the closest, at near-match confidence, and says so", async (t) => {
  mock(t, (u) => u.includes("fulltext]=") ? [record("MC", "TOYOTA MOTOR CREDIT CORPORATION")] : u.includes("legalName]=") ? [record("MC", "TOYOTA MOTOR CREDIT CORPORATION")] : []);
  const r = await lookupRegistry("", "Toyota Motor Corporation", "", "");
  assert.equal(r.lei, "MC");
  assert.ok(r.confidence <= 0.5, `confidence ${r.confidence}`);
  assert.match(r.reason, /^No register record carries the name "Toyota Motor Corporation" exactly; this is the closest name match/);
});

test("an exact name keeps full confidence and no near-match note", async (t) => {
  mock(t, (u) => u.includes("legalName]=") ? [record("T", "Tesla, Inc.")] : []);
  const r = await lookupRegistry("", "Tesla, Inc.", "", "");
  assert.equal(r.confidence, 0.92);
  assert.doesNotMatch(r.reason, /closest name match/);
});
