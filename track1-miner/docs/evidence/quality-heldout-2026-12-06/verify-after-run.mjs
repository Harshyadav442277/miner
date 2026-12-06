// Post-run primary-source checks for grading. Prints url, time read, value.
const at = () => new Date().toISOString();
const j = async (u, h = {}) => (await fetch(u, { headers: { "user-agent": "Mozilla/5.0 heldout-grader", accept: "application/json", ...h }, signal: AbortSignal.timeout(30000) })).json();
// BLS CPI-U: yoy for Sept 2026
{
  const d = await j("https://api.bls.gov/publicAPI/v2/timeseries/data/CUUR0000SA0?startyear=2025&endyear=2026");
  const rows = d.Results.series[0].data;
  const a = rows.find((x) => x.year === "2026" && x.period === "M09"), b = rows.find((x) => x.year === "2025" && x.period === "M09");
  console.log("BLS CPI Sep2026", a?.value, "Sep2025", b?.value, "yoy", a && b ? (((+a.value / +b.value) - 1) * 100).toFixed(2) : null, at());
}
// GLEIF: Samsung, Nestle
for (const n of ["SAMSUNG ELECTRONICS CO., LTD", "Nestlé S.A.", "Nestle S.A."]) {
  const d = await j(`https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D=${encodeURIComponent(n)}&page%5Bsize%5D=3`);
  console.log("GLEIF", n, at(), JSON.stringify((d.data ?? []).map((x) => [x.id, x.attributes.entity.legalName.name, x.attributes.entity.jurisdiction, x.attributes.entity.status])));
}
// DNS wildcard check for example.com via Cloudflare DoH
for (const t of ["A", "TXT", "MX"]) {
  const d = await j(`https://cloudflare-dns.com/dns-query?name=this-name-does-not-exist-zq81.example.com&type=${t}`, { accept: "application/dns-json" });
  console.log("DoH", t, "Status", d.Status, JSON.stringify(d.Answer ?? d.Authority?.slice(0, 1)).slice(0, 160), at());
}
// Python 3.14 release date: endoflife.date
{
  const d = await j("https://endoflife.date/api/python.json");
  console.log("endoflife python 3.14", JSON.stringify(d.find((x) => x.cycle === "3.14")), at());
}
// Super Bowl LIX winner and Nobel 2024 via Wikidata-less: skip
// EDGAR company tickers: Amazon, Ford
{
  const d = await j("https://www.sec.gov/files/company_tickers.json");
  const all = Object.values(d);
  console.log("EDGAR tickers", all.filter((x) => /^(AMZN|F|NVDA)$/.test(x.ticker)).map((x) => `${x.ticker}|${x.title}|${x.cik_str}`).join(" ; "), at());
}
