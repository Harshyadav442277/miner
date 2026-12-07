import { test } from "node:test";
import assert from "node:assert/strict";
import { screeningSubject } from "../src/sanctions";

test("a JSON request screens the value of its name field, not the word \"name\"", () => {
  // Production, 2026-12-07: this screened "name" and reported a possible match for SAIFI AMMARI at 0.9.
  const q = '{"name":"Vladimir Putin","country":"RU"}';
  assert.equal(screeningSubject(q).name, "Vladimir Putin");
  assert.equal(screeningSubject("", q).name, "Vladimir Putin");
  assert.equal(screeningSubject('Screen this record: { "entity": "Acme Trading LLC" }').name, "Acme Trading LLC");
});

test("a date of birth in a JSON request is still read", () => {
  const s = screeningSubject('{"full_name":"John Smith","dob":"1970-01-02"}');
  assert.equal(s.name, "John Smith");
  assert.equal(s.dob_year, 1970);
});

test("a quoted name outside JSON is read as before", () => {
  assert.equal(screeningSubject("Is 'Igor Sechin' on the OFAC list?").name, "Igor Sechin");
});
