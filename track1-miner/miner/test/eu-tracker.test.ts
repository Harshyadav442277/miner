import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { trackerParties, verifiedTracker, addTracker } from "../src/eu-tracker";
import type { SanctionsLists } from "../src/sanctions-lists";

const entry = { id: "1", subjectType: "person", regime: "ABC", financialSanction: {title: "123/2026"},
  identity: [{wholeName:"Example Name"}, {wholeName:"Alias Example"}], origin: {birthDate:"1971-01-01"} };

test("tracker includes only financial restrictions and rejects broken financial rows", () => {
  const parties = trackerParties([entry, {financialSanction:null,travelBan:{title:"travel"}}]);
  assert.equal(parties.length, 1);
  assert.deepEqual(parties[0]?.aliases, ["Alias Example"]);
  assert.deepEqual(parties[0]?.dob_years, [1971]);
  assert.throws(() => trackerParties([entry, entry]));
  assert.throws(() => trackerParties([{...entry,identity:[]}]));
});

test("tracker fails closed on old data, a torn update or incomplete contents and cannot double count", () => {
  const body = Buffer.from(JSON.stringify(Array.from({length:1200}, (_,i) => ({...entry,id:String(i)}))));
  const hash = createHash("sha1").update(body).digest("hex");
  const date = "2026-12-16", now = Date.parse(date);
  assert.equal(verifiedTracker(body, hash, date, now+8*86400000), null);
  assert.equal(verifiedTracker(body, "bad", date, now), null);
  const short = Buffer.from("[]");
  assert.equal(verifiedTracker(short, createHash("sha1").update(short).digest("hex"), date, now), null);
  const eu = verifiedTracker(body, hash, date, now);
  const empty: SanctionsLists = {parties:[],editions:[],unavailable:[],not_screened:["EU Financial Sanctions Consolidated List"]};
  assert.equal(addTracker(empty, null), empty);
  const combined = addTracker(empty, eu);
  assert.equal(combined.parties.length, 1200);
  assert.deepEqual(combined.not_screened, []);
  assert.equal(addTracker(combined, eu), combined);
});
