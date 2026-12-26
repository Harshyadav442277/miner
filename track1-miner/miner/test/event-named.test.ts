import assert from "node:assert/strict";
import { test } from "node:test";
import { instanceConflict, namesOtherEvent, restateEvent } from "../src/eventoutcome";

const now = new Date("2026-12-25T12:00:00Z");

test("an event named in front of the question is read as the question's event", () => {
  assert.equal(restateEvent("Super Bowl LIX winner: did the Philadelphia Eagles win?"), "Did the Philadelphia Eagles win Super Bowl LIX?");
  assert.equal(restateEvent("Resolve this: did the Fed cut rates?"), "Resolve this: did the Fed cut rates?");
});

test("a named past event is not settled from today's scoreboard", () => {
  assert.equal(namesOtherEvent("Who won the Super Bowl LIX, the Philadelphia Eagles or the Chiefs?", now), true);
  assert.equal(namesOtherEvent("Did the Eagles beat the Chiefs in 2025?", now), true);
  assert.equal(namesOtherEvent("Did the Eagles win today?", now), false);
  assert.equal(namesOtherEvent("Did the Eagles beat the Commanders?", now), false);
});

test("one flight's market does not decide a question about a whole year", () => {
  const q = "Did SpaceX launch Starship in 2026?";
  assert.equal(instanceConflict(q, "Will SpaceX launch Starship Flight Test 12 before July 2026?"), true);
  assert.equal(instanceConflict(q, "Will SpaceX launch Starship in March?"), true);
  assert.equal(instanceConflict(q, "Will SpaceX launch Starship by December 31, 2026?"), false);
  assert.equal(instanceConflict("Did SpaceX launch Starship Flight 12 in 2026?", "Starship Flight 12 launches in 2026?"), false);
});
