// usage: node parts-case.cjs <miner-dir> — the parts gate with every text upper-cased and lower-cased, sent as name
const path = require("node:path");
const { screenSanctions } = require(path.join(process.argv[2], "dist-test/src/sanctions"));
const innocent = ["Mohammed bin Salman Al Saud", "Abdullah bin Zayed Al Nahyan", "Mohamed Salah Hamed Ghaly", "Khalid Abdullah Al Rashid",
  "Fatima Zahra Benali", "Yusuf Ibrahim Abdi", "Hassan Ali Khan", "Ali Reza Tehrani", "Abdul Rahman Siddiqui", "Ivan Sergeyevich Petrov",
  "Anna Mikhailovna Volkova", "Dmitry Alexandrovich Smirnov", "Sergey Brin", "Pavel Durov", "Zhang Wei", "Li Na Wang", "Jack Ma",
  "National Bank of Canada", "Commonwealth Bank of Australia", "Bank of America", "Industrial and Commercial Bank of China", "State Bank of India",
  "Emirates NBD Bank", "Qatar National Bank", "First Abu Dhabi Bank", "Saudi National Bank", "Al Rajhi Bank", "Turkish Airlines",
  "Deutsche Bank AG", "HSBC Holdings plc", "China Construction Bank Corporation", "Bank of New York Mellon", "General Electric Company",
  "Russian businessman Ivan Petrov", "American CEO Tim Cook", "President Emmanuel Macron", "Indian billionaire Mukesh Ambani"];
const listed = ["Russian oligarch Roman Abramovich", "businessman Oleg Deripaska", "tycoon Gennady Timchenko", "Venezuelan leader Nicolas Maduro",
  "Iranian airline Mahan Air", "President Lukashenko", "KYC check: Viktor Vekselberg", "Due diligence on Alisher Usmanov",
  "Igor Sechin, CEO of Rosneft", "Chechen leader Ramzan Kadyrov", "banker Andrey Kostin", "Russian billionaire Alisher Usmanov"];
(async () => {
  for (const [label, texts] of [["innocent", innocent], ["listed", listed]]) {
    const count = {};
    for (const t of texts) for (const v of [t.toUpperCase(), t.toLowerCase()]) {
      const r = await screenSanctions("", v);
      const part = /^Possible match, not a clearance/.test(r.reason);
      const k = `${r.verdict}${part ? "+part" : ""}`;
      count[k] = (count[k] || 0) + 1;
      if (label === "innocent" ? part : !["match", "possible_match"].includes(r.verdict)) console.log(`${label} ${k} ${JSON.stringify(r.subject)} <- ${v} [${r.matches[0]?.name ?? ""}]`);
    }
    console.log(label, count);
  }
})();
