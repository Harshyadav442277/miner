import { test } from "node:test";
import assert from "node:assert/strict";
import { screeningSubject } from "../src/sanctions";

test("a JSON request screens the value of its name field, not the word \"name\"", () => {
  // Production, 2026-12-07: this screened "name" and reported a possible match for SAIFI AMMARI at 0.9.
  const q = '{"name":"Vladimir Putin","country":"RU"}';
  assert.equal(screeningSubject(q).name, "Vladimir Putin");
  assert.equal(screeningSubject("", q).name, "Vladimir Putin");
  assert.equal(screeningSubject('{ "entity": "Acme Trading LLC" }').name, "Acme Trading LLC");
});

test("a record placed beside a name never replaces it", () => {
  // Security review 2026-12-07: taking the field out of surrounding text would have screened only "John Doe".
  const typed = 'Vladimir Putin {"name":"John Doe"}';
  assert.match(screeningSubject("", typed).name, /Vladimir Putin/);
  assert.notEqual(screeningSubject(`Screen ${typed} against the OFAC list`).name, "John Doe");
});

test("a record with two name fields, or none, screens neither a field name nor a guess", () => {
  assert.equal(screeningSubject('{"name":"John Doe","entity":"Vladimir Putin"}').name, "");
  assert.equal(screeningSubject('{"country":"RU"}').name, "");
});

test("a repeated, nested or escaped name key screens nothing rather than the last one", () => {
  for (const q of ['{"name":"Vladimir Putin","name":"John Doe"}', '{"name":"John Doe","other":{"name":"Vladimir Putin"}}',
    '{"name":"Vladimir Putin","n\\u0061me":"John Doe"}']) {
    assert.equal(screeningSubject(q).name, "", q);
  }
  assert.equal(screeningSubject('{"name":"Jos\\u00e9 Garcia"}').name, "José Garcia", "an escape inside a value is ordinary JSON");
});

test("a record naming several parties is marked, so its clean wallet cannot clear it", async () => {
  // Security review 2026-12-07: {"name":"Vladimir Putin","entity":"John Doe","wallet":<clean>} read as a wallet check only.
  const q = '{"name":"Vladimir Putin","entity":"John Doe","wallet":"0x1111111111111111111111111111111111111111"}';
  assert.equal(screeningSubject(q).ambiguous, true);
  assert.equal(screeningSubject('{"name":["Vladimir Putin"]}').ambiguous, true);
  assert.equal(screeningSubject('{"wallet":"0x1111111111111111111111111111111111111111"}').ambiguous, undefined, "a wallet record alone is a wallet check");
});

test("an unreadable record in the name field is not replaced by a name from the question", () => {
  assert.equal(screeningSubject("Screen John Doe against the OFAC list", '{"name":"A B","entity":"C D"}').name, "");
});

test("a date of birth in a JSON request is still read", () => {
  const s = screeningSubject('{"full_name":"John Smith","dob":"1970-01-02"}');
  assert.equal(s.name, "John Smith");
  assert.equal(s.dob_year, 1970);
});

test("a quoted name outside JSON is read as before", () => {
  assert.equal(screeningSubject("Is 'Igor Sechin' on the OFAC list?").name, "Igor Sechin");
});
