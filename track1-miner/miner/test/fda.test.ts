import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalAsk, approvalFact, approvalParts } from "../src/fda";

// Shapes as openFDA Drugs@FDA returned them on 2026-12-03, trimmed.
const LURASIDONE = { application_number: "ANDA213248", sponsor_name: "ALEMBIC",
  submissions: [{ submission_type: "SUPPL", submission_status: "AP", submission_status_date: "20261119" }, { submission_type: "ORIG", submission_status: "AP", submission_status_date: "20210513" }],
  products: [{ brand_name: "LURASIDONE HYDROCHLORIDE", marketing_status: "Prescription", active_ingredients: [{ name: "LURASIDONE HYDROCHLORIDE" }] }] };
const BENAZEPRIL = { application_number: "ANDA076344", sponsor_name: "SUN PHARM INDS LTD",
  submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20040211" }],
  products: [{ brand_name: "BENAZEPRIL HYDROCHLORIDE", marketing_status: "Prescription", active_ingredients: [{ name: "BENAZEPRIL HYDROCHLORIDE" }] }] };
const OZEMPIC = { application_number: "NDA213051", sponsor_name: "NOVO",
  submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20190920" }],
  products: [{ brand_name: "OZEMPIC", marketing_status: "Prescription", active_ingredients: [{ name: "SEMAGLUTIDE" }] }] };

test("approvalAsk reads the product words of an approval or launch question, salts and companies' forms left out", () => {
  assert.deepEqual(approvalAsk("Will Alembic Lurasidone Hydrochloride be approved?")?.words, ["alembic", "lurasidone"]);
  assert.deepEqual(approvalAsk("Will Alcon Labs Inc. release MYDRIACYL?")?.words, ["alcon", "mydriacyl"]);
  assert.deepEqual(approvalAsk("Will DEPROCO launch SCANDONEST PLAIN?")?.words, ["deproco", "scandonest"]);
  assert.equal(approvalAsk("Will Bitcoin reach $100k?"), null);
  assert.equal(approvalAsk("Will SKB264 treat NSCLC?"), null);
});

test("approvalFact names the approved application that carries the product, its sponsor preferred (2026-12-03 audit)", () => {
  assert.equal(approvalFact([BENAZEPRIL, LURASIDONE], ["alembic", "lurasidone"]),
    "FDA Drugs@FDA (openFDA): LURASIDONE HYDROCHLORIDE by ALEMBIC, application ANDA213248, was approved on 2021-05-13; marketing status Prescription.");
  assert.equal(approvalFact([BENAZEPRIL], ["alembic", "lurasidone"]), null, "a product the question does not name is never the answer");
  assert.match(approvalFact([OZEMPIC], ["teva", "ozempic"])!, /^FDA Drugs@FDA \(openFDA\): OZEMPIC by NOVO,/, "whose product it is, never a claim about another company");
  assert.equal(approvalFact([{ ...OZEMPIC, submissions: [{ submission_type: "ORIG", submission_status: "TA", submission_status_date: "20190920" }] }], ["ozempic"]), null,
    "a tentative approval is not an approval");
});

test("approvalFact matches the drug among a research question's other words", () => {
  const blenrep = { application_number: "BLA761440", sponsor_name: "GLAXOSMITHKLINE LLC",
    submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20251023" }],
    products: [{ brand_name: "BLENREP", marketing_status: "Prescription", active_ingredients: [{ name: "BELANTAMAB MAFODOTIN-BLMF" }] }] };
  assert.equal(approvalFact([blenrep], ["belantamab", "trial", "show", "efficacy"]),
    "FDA Drugs@FDA (openFDA): BLENREP by GLAXOSMITHKLINE LLC, application BLA761440, was approved on 2025-10-23; marketing status Prescription.");
});

test("ties go to the brand named exactly, then the first approval; a new use gets no fact (review, 2026-12-03)", () => {
  const app = (no: string, brand: string, date: string) => ({ application_number: no, sponsor_name: "MERCK SHARP DOHME",
    submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: date }],
    products: [{ brand_name: brand, marketing_status: "Prescription", active_ingredients: [{ name: "PEMBROLIZUMAB" }] }] });
  assert.match(approvalFact([app("BLA761467", "KEYTRUDA QLEX", "20250919"), app("BLA125514", "KEYTRUDA", "20140904")], ["merck", "keytruda"])!,
    /KEYTRUDA by MERCK SHARP DOHME, application BLA125514, was approved on 2014-09-04/);
  assert.equal(approvalAsk("Will semaglutide pills be approved for Alzheimer's?"), null);
  assert.equal(approvalAsk("Will Merck's Keytruda be approved in early-stage head and neck cancer?"), null);
});

test("one short ordinary word is not a drug: a question about human lifespan is not answered with an insulin approval (audit 2026-12-05)", () => {
  const HUMULIN = { application_number: "BLA018780", sponsor_name: "LILLY",
    submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "19821028" }],
    products: [{ brand_name: "HUMULIN R PEN", marketing_status: "Over-the-counter", active_ingredients: [{ name: "INSULIN HUMAN" }] }] };
  assert.equal(approvalFact([HUMULIN], ["intermittent", "fasting", "extend", "human"]), null);
  // A brand named exactly, or a name long enough to be specific, still reads from a single word.
  assert.match(approvalFact([OZEMPIC], ["ozempic"]) ?? "", /OZEMPIC by NOVO/);
  assert.match(approvalFact([OZEMPIC], ["semaglutide"]) ?? "", /OZEMPIC by NOVO/);
  assert.equal(approvalFact([OZEMPIC], ["sema"]), null);
  assert.match(approvalFact([HUMULIN], ["humulin"]) ?? "", /HUMULIN R PEN by LILLY/, "a brand named by its first word still reads");
});

// Shapes as openFDA returned them on 2026-12-26, for questions the public feed asked that week.
const GLAND = { application_number: "ANDA220918", sponsor_name: "GLAND",
  submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: "20261217" }],
  products: [{ brand_name: "DIFELIKEFALIN ACETATE", marketing_status: "Prescription", active_ingredients: [{ name: "DIFELIKEFALIN ACETATE" }] }] };
const XELJANZ = (no: string, brand: string, date: string, sponsor: string) => ({ application_number: no, sponsor_name: sponsor,
  submissions: [{ submission_type: "ORIG", submission_status: "AP", submission_status_date: date }],
  products: [{ brand_name: brand, marketing_status: "Prescription", active_ingredients: [{ name: "TOFACITINIB CITRATE" }] }] });

test("the feed's shapes of an approval question are read; another regulator, form or an unnamed product is not", () => {
  assert.deepEqual(approvalAsk("Will Qilu Pharm Hainan FIDAXOMICIN tablet approved?")?.words, ["qilu", "pharm", "hainan", "fidaxomicin"]);
  assert.deepEqual(approvalAsk("Will Sandoz RIOCIGUAT tablet gain FDA approval?")?.words, ["sandoz", "riociguat"]);
  assert.deepEqual(approvalAsk("Will Haleon's new pediatric pain medication be approved?")?.words, ["haleon"]);
  for (const q of ["Will OPFOLDA be approved by EMA?", "Will DEXCEL launch NINTEDANIB ESYLATE in Europe by 2027?", "Will Novo launch Wegovy oral tablet?"]) assert.equal(approvalAsk(q), null, q);
});

test("a two-word brand written in full is its own application, whoever sponsors the other", () => {
  const apps = [XELJANZ("NDA213082", "XELJANZ", "20200925", "PFIZER"), XELJANZ("NDA208246", "XELJANZ XR", "20160223", "PF PRISM CV")];
  assert.match(approvalFact(apps, ["pfizer", "xeljanz"], "Pfizer's XELJANZ XR") ?? "", /XELJANZ XR by PF PRISM CV, application NDA208246/);
  assert.match(approvalFact(apps, ["pfizer", "xeljanz"], "Pfizer's XELJANZ") ?? "", /XELJANZ by PFIZER, application NDA213082/);
});

test("a fact line gives its parts and the application's own page", () => {
  assert.deepEqual(approvalParts(approvalFact([GLAND], ["gland", "difelikefalin"])!), { brand: "DIFELIKEFALIN ACETATE", sponsor: "GLAND", application: "ANDA220918", date: "2026-12-17",
    status: "Prescription", url: "https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=220918" });
  assert.equal(approvalParts("Something else."), null);
});

test("an element's name is not read as a drug: Chromium is a browser and Selenium a test tool", () => {
  assert.deepEqual(approvalAsk("Will Google release Chromium 150?")?.words, ["google"]);
  assert.equal(approvalAsk("Will Selenium be released?"), null);
});
