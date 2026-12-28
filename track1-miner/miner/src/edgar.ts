/**
 * SEC EDGAR, keyless: who a US filer is and what it has filed.
 *
 *   www.sec.gov/files/company_tickers.json        ticker and title to CIK   0.8 MB, once per instance
 *   data.sec.gov/submissions/CIK##########.json   identity and filing index  ~160 KB, 0.5 s (Tesla, 2026-10-13)
 *
 * SEC refuses anonymous clients; this descriptive user agent, with no email in
 * it, was answered 200 on 2026-09-15 and 2026-10-13 (fundamentals.ts).
 */
import { filerTokens, isFiller, listedAlike, listedFilers, sameWords, type Filer, type TickerRow } from "./filer-names";

const UA = "livecert-miner/1.0 (+https://miner-wine.vercel.app)";
const TIMEOUT_MS = Number(process.env.EDGAR_TIMEOUT_MS ?? 5_000);

export interface Filing {
  form: string;
  filed: string;
  /** EDGAR acceptance time, UTC. */
  accepted: string | null;
  accession: string;
  /** The period the filing reports on. */
  period: string | null;
  /** 8-K item numbers with their names. */
  items: Array<{ item: string; name: string }>;
  url: string;
}

export interface EdgarCompany {
  cik: number;
  name: string;
  tickers: string[];
  exchanges: string[];
  sic: string | null;
  sic_description: string | null;
  state_of_incorporation: string | null;
  business_address: string | null;
  mailing_address: string | null;
  former_names: Array<{ name: string; from: string | null; to: string | null }>;
  lei: string | null;
  filer_category: string | null;
  filings: Filing[];
  /** Index files holding the filings older than `filings` (the recent index keeps at least a year or 1,000). */
  older: Array<{ name: string; from: string; to: string }>;
  source_url: string;
}

/** Form 8-K item names, from the form's own instructions. */
export const ITEMS: Record<string, string> = {
  "1.01": "Entry into a Material Definitive Agreement", "1.02": "Termination of a Material Definitive Agreement",
  "1.03": "Bankruptcy or Receivership", "1.04": "Mine Safety", "1.05": "Material Cybersecurity Incidents",
  "2.01": "Completion of Acquisition or Disposition of Assets", "2.02": "Results of Operations and Financial Condition",
  "2.03": "Creation of a Direct Financial Obligation", "2.04": "Triggering Events That Accelerate a Financial Obligation",
  "2.05": "Costs Associated with Exit or Disposal Activities", "2.06": "Material Impairments",
  "3.01": "Notice of Delisting or Failure to Satisfy a Listing Rule", "3.02": "Unregistered Sales of Equity Securities",
  "3.03": "Material Modification to Rights of Security Holders", "4.01": "Changes in Registrant's Certifying Accountant",
  "4.02": "Non-Reliance on Previously Issued Financial Statements", "5.01": "Changes in Control of Registrant",
  "5.02": "Departure or Appointment of Directors or Officers", "5.03": "Amendments to Articles of Incorporation or Bylaws",
  "5.07": "Submission of Matters to a Vote of Security Holders", "5.08": "Shareholder Director Nominations",
  "7.01": "Regulation FD Disclosure", "8.01": "Other Events", "9.01": "Financial Statements and Exhibits",
};

async function getJson(url: string): Promise<unknown | null> {
  const r = await fetch(url, { headers: { accept: "application/json", "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

let tickers: Promise<TickerRow[]> | null = null;

const decode =(t: string): string => t.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

/**
 * EDGAR's own company-name search, for filers that have no ticker and so are not in company_tickers.json (foreign
 * issuers and ADR sponsors such as SIEMENS AG, CIK 940418; funds; private registrants). A name with several
 * matches comes back as a list, a single match as the filer's page. `undefined` is an outage. Pure of state.
 */
export async function searchFilers(name: string): Promise<Array<{ cik: number; title: string }> | undefined> {
  let html: string;
  try {
    const r = await fetch(`https://www.sec.gov/cgi-bin/browse-edgar?company=${encodeURIComponent(name.slice(0, 120))}&owner=include&count=40&action=getcompany`,
      { headers: { accept: "text/html", "user-agent": UA }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) return undefined;
    html = await r.text();
  } catch {
    return undefined;
  }
  return parseFilerSearch(html);
}

/** The filers on EDGAR's company search page: a list of rows, or the one filer a unique match opens. Pure. */
export function parseFilerSearch(html: string): Array<{ cik: number; title: string }> {
  const out: Array<{ cik: number; title: string }> = [];
  for (const m of html.matchAll(/<a href="[^"]*[?&;]CIK=(\d{10})[^"]*"[^>]*>\d{10}<\/a><\/td>\s*<td[^>]*>([\s\S]*?)(?:<br\s*\/?>|<\/td>)/g)) {
    const title = decode(m[2]!);
    if (title) out.push({ cik: Number(m[1]), title });
  }
  if (out.length) return out;
  const one = html.match(/<span class="companyName">([\s\S]*?)\s*<acronym[^>]*>CIK<\/acronym>#:\s*<a [^>]*CIK=(\d{10})/);
  return one ? [{ cik: Number(one[2]), title: decode(one[1]!) }] : [];
}

/** SEC's ticker file in its own order, read once per instance. `undefined` is an outage. */
async function listed(): Promise<TickerRow[] | undefined> {
  tickers ??= getJson("https://www.sec.gov/files/company_tickers.json").then((j) => {
    const rows = Object.values((j ?? {}) as Record<string, { cik_str?: number; ticker?: string; title?: string }>)
      .filter((r) => r.ticker && Number.isFinite(r.cik_str))
      .map((r) => ({ cik: Number(r.cik_str), ticker: String(r.ticker).toUpperCase(), title: String(r.title ?? ""), tokens: filerTokens(String(r.title ?? "")) }));
    if (rows.length < 1_000) throw new Error("ticker file unreadable");
    return rows;
  });
  try {
    return await tickers;
  } catch {
    tickers = null;
    return undefined;
  }
}

/** A ticker or a company name to its CIK, or null when no filer has that name. See `resolveCiks`. */
export async function resolveCik(subject: string, search = false): Promise<Filer | null | undefined> {
  const all = await resolveCiks(subject, search);
  return all === undefined ? undefined : all?.[0] ?? null;
}

/**
 * Every filer the subject names (at most three): "Siemens AG" is two EDGAR registrants. `undefined` is an outage, `null` is no
 * such filer. A listed company comes first (filer-names.ts). With `search`, a brand may stand for a longer title, and a name the
 * ticker file does not hold is looked up on EDGAR's company search, where only the same words count.
 */
export async function resolveCiks(subject: string, search = false): Promise<Filer[] | null | undefined> {
  const rows = await listed();
  if (!rows) return undefined;
  const s = subject.trim();
  // A CIK as given ("CIK 0002013810", "0002013810"): Form D filers (funds, LLCs) are not in the ticker file, and the
  // network asks for them by CIK every hour (2026-12-03 audit). EDGAR's own index names the filer.
  const ck = s.match(/^(?:CIK\s*:?\s*(\d{1,10})|(\d{10}))$/i);
  if (ck) {
    const cik = Number(ck[1] ?? ck[2]);
    if (cik > 0) return [{ cik, title: rows.find((r) => r.cik === cik)?.title ?? `CIK ${String(cik).padStart(10, "0")}` }];
  }
  const hit = listedFilers(rows, s, search);
  const want = filerTokens(s);
  if (hit.length || !search || !want.length) return hit.length ? hit : null;
  // Searched without the legal form: EDGAR matches the text, and "siemens ag" misses SIEMENS AKTIENGESELLSCHAFT.
  // A search that did not answer, twice, is an outage: "No SEC registrant matching Nordstrom" was said of a failed read (2026-12-29).
  const answered = await searchFilers(want.join(" ")) ?? await searchFilers(want.join(" "));
  if (!answered) return undefined;
  const found = answered.filter((r) => sameWords(filerTokens(r.title), want)).slice(0, 3);
  return found.length ? found : null;
}

/** Listed companies whose titles begin with a name that settles on none of them. */
export const alikeFilers = async (subject: string): Promise<Filer[]> => listedAlike((await listed()) ?? [], subject);

/**
 * The one listed filer whose name begins with the subject's first two words, for a subsidiary that files nothing itself: "Circle
 * Internet Financial, LLC" and Circle Internet Group, Inc. Null when none or several do. The caller says which filer it read.
 */
export async function relatedFiler(subject: string): Promise<{ cik: number; title: string } | null> {
  const want = filerTokens(subject);
  const rows = await (tickers ?? Promise.resolve([])).catch(() => [] as TickerRow[]);
  if (want.length < 2 || want.slice(0, 2).some((w) => w.length < 4 || isFiller(w))) return null;
  const found = new Map(rows.filter((r) => r.tokens[0] === want[0] && r.tokens[1] === want[1]).map((r) => [r.cik, r.title]));
  return found.size === 1 ? { cik: [...found.keys()][0]!, title: [...found.values()][0]! } : null;
}

const address = (a: Record<string, string | null> | undefined): string | null =>
  a ? [a.street1, a.street2, a.city, a.stateOrCountryDescription, a.zipCode].filter(Boolean).join(", ") || null : null;

/** Parallel arrays of EDGAR's submissions index to filings, in the order given. */
function rowsToFilings(cik: number, r: Record<string, Array<string | null>>): Filing[] {
  return (r.form ?? []).map((form, i) => {
    const accession = String(r.accessionNumber?.[i] ?? "");
    const doc = r.primaryDocument?.[i] ?? "";
    return {
      form: String(form),
      filed: String(r.filingDate?.[i] ?? ""),
      accepted: r.acceptanceDateTime?.[i] ? String(r.acceptanceDateTime[i]) : null,
      accession,
      period: r.reportDate?.[i] ? String(r.reportDate[i]) : null,
      items: String(r.items?.[i] ?? "").split(",").map((x) => x.trim()).filter(Boolean).map((item) => ({ item, name: ITEMS[item] ?? "Item" })),
      url: `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replace(/-/g, "")}/${doc}`,
    };
  });
}

/** Filings from the older index files that end on or after `from` (at most three files). `undefined` when one could not be read. */
export async function olderFilings(co: EdgarCompany, from: string): Promise<Filing[] | undefined> {
  // Read together, at most two files: each is up to a few MB, and the route has 11 s.
  const read = await Promise.all(co.older.filter((o) => o.to >= from).slice(0, 2).map(async (f) => {
    try {
      return (await getJson(`https://data.sec.gov/submissions/${f.name}`)) as Record<string, Array<string | null>> | null;
    } catch {
      return undefined;
    }
  }));
  if (read.includes(undefined)) return undefined;
  return read.flatMap((j) => (j ? rowsToFilings(co.cik, j) : [])).sort((a, b) => b.filed.localeCompare(a.filed));
}

/** A filer's identity and its recent filings, newest first. `undefined` is an outage. */
export async function submissions(cik: number): Promise<EdgarCompany | null | undefined> {
  const id = String(cik).padStart(10, "0");
  let j: Record<string, unknown> | null;
  try {
    j = (await getJson(`https://data.sec.gov/submissions/CIK${id}.json`)) as Record<string, unknown> | null;
  } catch {
    return undefined;
  }
  if (!j) return null;
  const files = ((j.filings as { files?: Array<{ name?: string; filingFrom?: string; filingTo?: string }> } | undefined)?.files ?? [])
    .filter((f) => f.name && f.filingTo).map((f) => ({ name: String(f.name), from: String(f.filingFrom ?? ""), to: String(f.filingTo) }));
  const filings = rowsToFilings(cik, ((j.filings as { recent?: Record<string, unknown[]> } | undefined)?.recent ?? {}) as Record<string, Array<string | null>>);
  const addresses = j.addresses as Record<string, Record<string, string | null>> | undefined;
  return {
    cik,
    name: String(j.name ?? ""),
    tickers: (j.tickers as string[] | undefined) ?? [],
    exchanges: ((j.exchanges as Array<string | null> | undefined) ?? []).filter((x): x is string => Boolean(x)),
    sic: (j.sic as string) || null,
    sic_description: (j.sicDescription as string) || null,
    state_of_incorporation: (j.stateOfIncorporationDescription as string) || (j.stateOfIncorporation as string) || null,
    business_address: address(addresses?.business),
    mailing_address: address(addresses?.mailing),
    former_names: ((j.formerNames as Array<{ name: string; from?: string; to?: string }> | undefined) ?? [])
      .map((f) => ({ name: f.name, from: f.from?.slice(0, 10) ?? null, to: f.to?.slice(0, 10) ?? null })),
    lei: (j.lei as string) || null,
    filer_category: (j.category as string) || null,
    filings,
    older: files,
    source_url: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${id}`,
  };
}
