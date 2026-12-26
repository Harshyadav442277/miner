/**
 * Every company's 8-Ks under Item 1.05 (material cybersecurity incidents), from EDGAR's own full-text search.
 *
 * The search matches words, so a filing counts only when EDGAR's record of it lists item 1.05: of 39 hits for "Item 1.05" in the
 * year to 26 December 2026, 28 were filed under that item and the others mention it. Two phrases are searched, because each misses
 * filings the other finds. The search returns at most 100 a phrase, which covers a year.
 */
const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
const SEARCH = "https://efts.sec.gov/LATEST/search-index";
const MS = Number(process.env.EDGAR_TIMEOUT_MS ?? 5_000);

export interface CyberFiling { company: string; cik: number; filed: string; url: string }
interface Hit { _id?: string; _source?: { display_names?: string[]; ciks?: string[]; file_date?: string; adsh?: string; items?: string[] } }

/** The filings under item 1.05 among a search's hits, newest first, one for each accession. Pure. */
export function cyberHits(hits: Hit[]): CyberFiling[] {
  const out = new Map<string, CyberFiling>();
  for (const h of hits) {
    const s = h._source;
    if (!s?.adsh || !s.file_date || !(s.items ?? []).includes("1.05") || out.has(s.adsh)) continue;
    const cik = Number(s.ciks?.[0]);
    const file = h._id?.split(":")[1] ?? "";
    out.set(s.adsh, { company: (s.display_names?.[0] ?? "").replace(/\s*\(CIK \d+\)\s*$/, "").replace(/\s{2,}/g, " ").trim(), cik, filed: s.file_date,
      url: `https://www.sec.gov/Archives/edgar/data/${cik}/${s.adsh.replace(/-/g, "")}/${file}` });
  }
  return [...out.values()].sort((a, b) => b.filed.localeCompare(a.filed));
}

/** Item 1.05 filings between two days, or undefined when the search did not answer. */
export async function cyberFilings(since: string, until: string): Promise<CyberFiling[] | undefined> {
  const read = await Promise.all(['"Item 1.05"', '"Material Cybersecurity Incidents"'].map(async (q) => {
    try {
      const r = await fetch(`${SEARCH}?${new URLSearchParams({ q, forms: "8-K", dateRange: "custom", startdt: since, enddt: until })}`,
        { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(MS) });
      return r.ok ? ((await r.json()) as { hits?: { hits?: Hit[] } }).hits?.hits ?? [] : undefined;
    } catch { return undefined; }
  }));
  if (read.every((x) => x === undefined)) return undefined;
  return cyberHits(read.flatMap((x) => x ?? []));
}
