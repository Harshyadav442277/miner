// node fraud-agreement.js <replica miner dir> <index.json> <out.json>
// Same wallet through /sanctions-screen (screenSanctions) and /fraud-check (assessFraud): do they agree on "listed by OFAC"?
// The sanctions side reads the saved index; the fraud side reads the 0xB10C mirror of OFAC's ETH list live (EVM addresses) or
// calls screenSanctions (other chains), exactly as fraud.ts does.
const fs = require("fs");
const path = require("path");
const [root, indexFile, outFile] = process.argv.slice(2);
process.env.SANCTIONS_INDEX_URL = "http://index.local/sanctions-index.json";
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (String(url) === process.env.SANCTIONS_INDEX_URL) return new Response(fs.readFileSync(indexFile), { status: 200 });
  return realFetch(url, opts);
};
const { screenSanctions } = require(path.join(root, "dist-test/src/sanctions.js"));
const { assessFraud } = require(path.join(root, "dist-test/src/fraud.js"));
const CASES = [
  ["evm listed in SDN.CSV (Lazarus)", "0x098B716B8Aaf21512996dC57EB0615e2383E2f96", true],
  ["evm listed, SDN_COMMENTS overflow only (MESRI)", "0x9697749A9e8D6C119D8EEb0d6268a1b99C40684c", true],
  ["evm listed, overflow only, other address (MESRI)", "0x9DD7fA4B4950154F7e75BdD8A77266B99b94Ec08", true],
  ["evm listed, ARB/BSC (SIM Hyon Sop)", "0x4f47bc496083c727c5fbe3ce9cdf2b0f6496270c", true],
  ["Tornado Cash router (delisted 2025-03-21)", "0x8589427373D6D84E98730D7795D8f6f8731FDA16", false],
  ["Tornado Cash first listed-then-deleted address", "0x12D66f87A04A9E220743712cE6d9bB1B5616B8Fc", false],
  ["evm clean (vitalik.eth)", "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", false],
  ["bitcoin listed in SDN.CSV (MESRI)", "12aNKp2iDKuhEde2YfPdd4DFGenRUTKupL", true],
  ["bitcoin listed, overflow only (SECONDEYE)", "1GqChmWqGtsaLrGbHfgdrV5Nkvahtjjuxr", true],
  ["tron listed, overflow only (ISIL Khorasan)", "TVXHp8bMrpRd5HGy3w1yu9f87qwRrMHFp8", true],
  ["solana listed in SDN.CSV", "42RLPACwZPx3vYYmxSueqsogfynBDqXK298EDsNoyoHi", true],
  ["xrp listed, overflow only (CHATEX)", "rnXyVQzgxZe7TR1EPzTkGj2jxH4LMJYh66", true],
  ["bitcoin clean (genesis)", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", false],
];
(async () => {
  const rows = [];
  for (const [label, addr, listed] of CASES) {
    const s = await screenSanctions("", addr);
    const f = await assessFraud(`Is ${addr} a risky address?`);
    const sanctionsSaysListed = s.verdict === "match";
    const fraudSaysListed = f.sanctioned === true || f.verdict === "high_risk";
    rows.push({ label, addr, truth_listed_by_ofac_now: listed, sanctions: { verdict: s.verdict, subject_type: s.subject_type }, fraud: { verdict: f.verdict, sanctioned: f.sanctioned ?? null, error: f.error ?? null },
      sanctions_correct: sanctionsSaysListed === listed, fraud_correct: fraudSaysListed === listed, agree: sanctionsSaysListed === fraudSaysListed });
    const r = rows[rows.length - 1];
    console.log(`${r.agree ? "agree   " : "DISAGREE"} sanctions=${s.verdict}${r.sanctions_correct ? "" : "(wrong)"} fraud=${f.verdict}/${f.sanctioned}${r.fraud_correct ? "" : "(wrong)"}  ${label}`);
  }
  fs.writeFileSync(outFile, JSON.stringify({ ran_at: new Date().toISOString(), rows }, null, 1));
})();
