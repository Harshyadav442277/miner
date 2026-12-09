// usage: node parts-gate.cjs <miner-dir>   (dist-test built) — screens against the real lists
const path = require("node:path");
const { screenSanctions } = require(path.join(process.argv[2], "dist-test/src/sanctions"));
const innocentNames = ["Mohammed bin Salman Al Saud", "Abdullah bin Zayed Al Nahyan", "Mohamed Salah Hamed Ghaly", "Ahmed Hassan Mahmoud Ali",
  "Khalid Abdullah Al Rashid", "Fatima Zahra Benali", "Yusuf Ibrahim Abdi", "Hassan Ali Khan", "Ali Reza Tehrani", "Abdul Rahman Siddiqui",
  "Ivan Sergeyevich Petrov", "Anna Mikhailovna Volkova", "Dmitry Alexandrovich Smirnov", "Sergey Brin", "Pavel Durov", "Nikolai Storonsky",
  "Zhang Wei", "Li Na Wang", "Jack Ma", "Lei Jun", "Ma Huateng", "Wang Jianlin",
  "National Bank of Canada", "Commonwealth Bank of Australia", "Bank of America", "Industrial and Commercial Bank of China", "State Bank of India",
  "Emirates NBD Bank", "Qatar National Bank", "First Abu Dhabi Bank", "Saudi National Bank", "Al Rajhi Bank", "Turkish Airlines", "Qatar Airways",
  "Deutsche Bank AG", "HSBC Holdings plc", "Standard Chartered PLC", "China Construction Bank Corporation", "Bank of New York Mellon",
  "General Electric Company", "Will Smith", "Do Kwon", "Tim Cook", "Satya Nadella"];
const innocentDescribed = ["Russian businessman Ivan Petrov", "American CEO Tim Cook", "President Emmanuel Macron", "Prime Minister Narendra Modi",
  "Chancellor Olaf Scholz", "Indian billionaire Mukesh Ambani", "Chinese tech founder Jack Ma", "Emirati businessman Mohamed Alabbar",
  "KYC check: Satya Nadella", "Due diligence on Infosys Limited", "Tim Cook, CEO of Apple", "Satya Nadella (Microsoft chief executive)",
  "Is Saudi crown prince Mohammed bin Salman sanctioned?", "Is Turkish president Recep Tayyip Erdogan sanctioned?", "Can we pay Qatar National Bank?",
  "Is the Pakistani cricketer Babar Azam on a sanctions list?", "Our supplier is Shenzhen Huaqiang Electronics Co Ltd, any issue?",
  "Is Nigerian businessman Aliko Dangote sanctioned?", "Is Egyptian footballer Mohamed Salah sanctioned?"];
const listedDescribed = ["Russian oligarch Roman Abramovich", "businessman Oleg Deripaska", "tycoon Gennady Timchenko", "Venezuelan leader Nicolas Maduro",
  "Iranian airline Mahan Air", "President Lukashenko", "Is Belarusian president Lukashenko sanctioned?", "Is Russian president Putin sanctioned?",
  "KYC check: Viktor Vekselberg", "Due diligence on Alisher Usmanov", "Can we hire Viktor Bout as a consultant?", "Igor Sechin, CEO of Rosneft",
  "Roman Abramovich (Chelsea FC former owner)", "North Korea's Kim Jong Un", "Chechen leader Ramzan Kadyrov", "former Russian president Dmitry Medvedev",
  "Hezbollah leader Hassan Nasrallah", "banker Andrey Kostin", "Russian billionaire Alisher Usmanov", "the Russian state bank Sberbank"];
(async () => {
  const show = async (label, texts) => {
    console.log(`--- ${label}`);
    const count = {};
    for (const t of texts) {
      for (const [how, r] of [["name", await screenSanctions("", t)], ["query", await screenSanctions(t)]]) {
        count[r.verdict] = (count[r.verdict] || 0) + 1;
        const part = /^Possible match, not a clearance/.test(r.reason) ? " [PART]" : "";
        console.log(`${r.verdict.padEnd(14)} ${how.padEnd(5)} ${JSON.stringify(r.subject)} <- ${t}${r.matches[0] ? `  [${r.matches[0].name}]` : ""}${part}`);
      }
    }
    console.log(label, count);
  };
  const t0 = Date.now();
  await show("innocent names", innocentNames);
  await show("innocent with words around", innocentDescribed);
  await show("listed with words around", listedDescribed);
  console.log("total ms", Date.now() - t0);
})();
